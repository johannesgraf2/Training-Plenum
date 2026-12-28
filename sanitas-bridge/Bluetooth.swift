import CoreBluetooth
import Foundation

struct Settings: Decodable, Equatable {
    let search: Bool
    var link: String?
    var device: UUID?
    var slot: Int?
    var pin: String?
}

// All delegate callbacks and changes from the server run on the main queue.
final class Radio: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let currentTime = CBUUID(string: "2A2B")
    private let weight = CBUUID(string: "2A9D")
    private let composition = CBUUID(string: "2A9C")
    private let control = CBUUID(string: "2A9F")
    private let displayCode = CBUUID(string: "0001")
    private let measure = CBUUID(string: "0006")
    private var central: CBCentralManager?
    private var scale: CBPeripheral?
    private var pendingServices = Set<CBUUID>()
    private var chars = [CBUUID: CBCharacteristic]()
    private var pendingNotify = Set<CBUUID>()
    private var decoder = SBF72()
    private var authorized = false
    private var timeout: Timer?
    private var settings = Settings(search: false)

    var changed: (() -> Void)?
    private(set) var state = "idle" { didSet { if oldValue != state { changed?() } } }
    private(set) var devices = [UUID]()
    var received: ((Reading) -> Void)?

    func apply(_ next: Settings) {
        guard settings != next else { return }
        let previous = settings
        settings = next
        if next.link != nil && previous.link == next.link {
            if let scale, scale.state == .connected, state == "pin", next.pin != nil {
                authorize(scale)
            } else if next.pin == nil && state == "denied" {
                disconnect()
                resume()
            }
            return
        }
        disconnect()
        devices.removeAll()
        state = "idle"
        if next.search || next.device != nil {
            if central == nil {
                if CBManager.authorization == .notDetermined { state = "permission" }
                central = CBCentralManager(delegate: self, queue: .main,
                                           options: [CBCentralManagerOptionShowPowerAlertKey: false])
            } else {
                resume()
            }
        }
    }

    private func disconnect() {
        timeout?.invalidate()
        if central?.state == .poweredOn {
            central?.stopScan()
            if let scale { central?.cancelPeripheralConnection(scale) }
        }
        scale?.delegate = nil
        scale = nil
        authorized = false
        decoder = SBF72()
        chars.removeAll()
        pendingNotify.removeAll()
        pendingServices.removeAll()
    }

    private func resume() {
        guard let central, settings.search || settings.device != nil, scale == nil else { return }
        guard central.state == .poweredOn else {
            state = central.state == .poweredOff ? "off" : "permission"
            return
        }
        state = "scanning"
        if let id = settings.device, let saved = central.retrievePeripherals(withIdentifiers: [id]).first {
            connect(saved)
        } else {
            central.scanForPeripherals(withServices: nil)
        }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state != .poweredOn { disconnect() }
        resume()
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let id = peripheral.identifier
        if settings.device == id && scale == nil {
            connect(peripheral)
        } else if settings.search && devices.count < 8 && !devices.contains(id) {
            let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name ?? ""
            if SBF72.matches(name) { devices.append(id); changed?() }
        }
    }

    private func connect(_ peripheral: CBPeripheral) {
        central?.stopScan()
        scale = peripheral
        peripheral.delegate = self
        // CoreBluetooth keeps this pending while the scale sleeps. No scan of other devices is needed.
        central?.connect(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard peripheral === scale else { return }
        state = "connecting"
        timeout = Timer.scheduledTimer(withTimeInterval: 75, repeats: false) { [weak self] _ in
            self?.retry(error: false)
        }
        peripheral.discoverServices(["181D", "181B", "181C", "FFFF", "1805"].map { CBUUID(string: $0) })
    }

    private func retry(error: Bool) {
        disconnect()
        if error { state = "error" }
        else if state != "invalid" && state != "denied" { state = "scanning" }
        DispatchQueue.main.asyncAfter(deadline: .now() + (error ? 12 : 2)) { [weak self] in
            guard let self, self.state != "denied" else { return }
            self.resume()
        }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if peripheral === scale { retry(error: false) }
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if peripheral === scale { retry(error: true) }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard peripheral === scale else { return }
        guard error == nil, let services = peripheral.services, !services.isEmpty else { return retry(error: true) }
        pendingServices = Set(services.map { $0.uuid })
        for service in services {
            peripheral.discoverCharacteristics([weight, composition, control, displayCode, measure, currentTime], for: service)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard peripheral === scale else { return }
        guard error == nil else { return retry(error: true) }
        for item in service.characteristics ?? [] { chars[item.uuid] = item }
        pendingServices.remove(service.uuid)
        guard pendingServices.isEmpty else { return }
        guard chars[control] != nil, chars[weight] != nil || chars[composition] != nil else { return retry(error: true) }
        pendingNotify = Set([weight, composition, control, displayCode].filter { id in
            guard let item = chars[id] else { return false }
            return id != displayCode || (settings.pin == nil && !item.properties.intersection([.notify, .indicate]).isEmpty)
        })
        for id in pendingNotify {
            if let item = chars[id] { peripheral.setNotifyValue(true, for: item) }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic,
                    error: Error?) {
        guard peripheral === scale, pendingNotify.remove(characteristic.uuid) != nil else { return }
        if characteristic.uuid != displayCode && (error != nil || !characteristic.isNotifying) { return retry(error: true) }
        if pendingNotify.isEmpty { authorize(peripheral) }
    }

    private func write(_ data: Data, to id: CBUUID) {
        guard let item = chars[id] else { return }
        if item.properties.contains(.write) { scale?.writeValue(data, for: item, type: .withResponse) }
        else if item.properties.contains(.writeWithoutResponse) { scale?.writeValue(data, for: item, type: .withoutResponse) }
    }

    private func authorize(_ peripheral: CBPeripheral) {
        guard peripheral === scale, let slot = settings.slot, (1...8).contains(slot) else { return }
        if let pin = settings.pin, let data = SBF72.consent(slot: slot, pin: pin) {
            state = "connecting"
            write(data, to: control)
        } else {
            state = "pin"
            write(Data([0x10 + UInt8(slot)]), to: displayCode)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        if peripheral === scale && characteristic.uuid == control && error != nil { retry(error: true) }
        if characteristic.uuid == currentTime && error != nil { NSLog("Waage hat die Uhrzeit nicht angenommen.") }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral === scale, error == nil, let data = characteristic.value, let slot = settings.slot else { return }
        if characteristic.uuid == control {
            guard settings.pin != nil, data.count >= 3, data.starts(with: [0x20, 0x02]) else { return }
            guard data[2] == 1 else {
                if data[2] == 5 { state = "denied"; disconnect() }
                else { retry(error: true) }
                return
            }
            authorized = true
            state = "ready"
            // The scale can start counting at midnight after a battery change. Set its
            // local time before requesting a fresh reading. Do not redate stored records.
            write(SBF72.clock(), to: currentTime)
            write(Data([0]), to: measure)
        } else if authorized && (characteristic.uuid == weight || characteristic.uuid == composition) {
            do {
                if let row = try decoder.decode(data, body: characteristic.uuid == composition, slot: slot) {
                    state = "ready"
                    received?(row)
                }
            } catch {
                state = "invalid"
                let header = data.prefix(characteristic.uuid == composition ? 2 : 1)
                NSLog("Unbekanntes Messformat: %@, %d Bytes, Flags %@", characteristic.uuid.uuidString,
                      data.count, header.map { String(format: "%02x", $0) }.joined())
            }
        }
    }
}
