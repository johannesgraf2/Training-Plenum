import CoreBluetooth
import Foundation

struct Settings: Decodable, Equatable {
    let search: Bool
    var link: String?
    var device: UUID?
    var slot: Int?
    var pin: String?
}

// Timings for this binding only. No peripheral identifiers, codes or measurement data.
struct RadioStatus: Encodable {
    var scans = 0
    var seenAt: Int?
    var connectedAt: Int?
    var receivedAt: Int?
    var otherAt: Int?
    var issue: String?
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
    private var awaitingConsent = false
    private var earlyPackets = [(data: Data, body: Bool)]()
    private(set) var timeout: Timer?
    private var settings = Settings(search: false)
    private var now: Int { Int(Date().timeIntervalSince1970) }

    var changed: (() -> Void)?
    private(set) var state = "idle" { didSet { if oldValue != state { changed?() } } }
    private(set) var status = RadioStatus()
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
        status = RadioStatus()
        devices.removeAll()
        state = "idle"
        if next.search || next.device != nil {
            if central == nil {
                if CBManager.authorization == .notDetermined { state = "permission" }
                central = CBCentralManager(delegate: self, queue: .main,
                                           options: [CBCentralManagerOptionShowPowerAlertKey: false])
            } else {
                resume(immediate: true)
            }
        }
    }

    private func disconnect() {
        timeout?.invalidate()
        timeout = nil
        if central?.state == .poweredOn {
            if central?.isScanning == true { central?.stopScan() }
            if let scale, scale.state != .disconnected { central?.cancelPeripheralConnection(scale) }
        }
        scale?.delegate = nil
        scale = nil
        authorized = false
        awaitingConsent = false
        earlyPackets.removeAll()
        decoder = SBF72()
        chars.removeAll()
        pendingNotify.removeAll()
        pendingServices.removeAll()
    }

    private func schedule(after seconds: TimeInterval, _ action: @escaping (Radio) -> Void) {
        timeout?.invalidate()
        timeout = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] timer in
            guard let self, self.timeout === timer else { return }
            self.timeout = nil
            action(self)
        }
    }

    private func resume(immediate: Bool = false) {
        guard let central, settings.search || settings.device != nil, scale == nil else { return }
        guard state != "denied" || settings.pin == nil else { return }
        guard central.state == .poweredOn else {
            state = central.state == .poweredOff ? "off" : "permission"
            return
        }
        state = "scanning"
        // Don't require service UUIDs in the advertisement. Match the bound peripheral
        // in didDiscover. Start a fresh scan even if stopScan is still completing.
        central.scanForPeripherals(withServices: nil)
        status.scans += 1
        guard settings.device != nil else { return }
        if immediate {
            trySavedDevice()
        } else {
            // Give fresh advertisements a chance before using the cached handle.
            schedule(after: 8) { $0.trySavedDevice() }
        }
    }

    private func trySavedDevice() {
        guard let central, central.state == .poweredOn, let id = settings.device, scale == nil else { return }
        // Keep the direct route for directed advertisements and existing OS connections.
        // CoreBluetooth connect() has no deadline of its own.
        if let saved = central.retrievePeripherals(withIdentifiers: [id]).first {
            connect(saved)
        }
        schedule(after: 22) { radio in
            radio.disconnect()
            radio.resume()
        }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state != .poweredOn { disconnect() }
        resume(immediate: true)
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let id = peripheral.identifier
        guard central.state == .poweredOn, state == "scanning" else { return }
        if settings.device == id {
            status.seenAt = now
            status.issue = nil
            if let cached = scale, cached !== peripheral {
                cached.delegate = nil
                central.cancelPeripheralConnection(cached)
                scale = nil
            }
            if scale == nil { connect(peripheral) }
            // A pending direct connect already targets this UUID. Do not start a
            // competing connection or let the idle refresh cancel it mid-wake.
            state = "connecting"
            schedule(after: 12) { $0.retry(error: true) }
            return
        }
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? peripheral.name ?? ""
        guard SBF72.matches(name) else { return }
        if settings.device != nil {
            status.otherAt = now
        } else if settings.search && devices.count < 8 && !devices.contains(id) {
            devices.append(id)
            changed?()
        }
    }

    private func connect(_ peripheral: CBPeripheral) {
        scale = peripheral
        peripheral.delegate = self
        central?.connect(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard peripheral === scale, peripheral.state == .connected else { return }
        central.stopScan()
        status.connectedAt = now
        status.issue = nil
        state = "connecting"
        schedule(after: 25) { $0.retry(error: true) }
        peripheral.discoverServices(["181D", "181B", "181C", "FFFF", "1805"].map { CBUUID(string: $0) })
    }

    private func retry(error: Bool) {
        if error { status.issue = scale?.state == .connected ? "setup" : "connect" }
        disconnect()
        if error {
            state = "error"
            schedule(after: 1) { $0.resume() }
        } else {
            resume()
        }
    }

    // Let the scale end the session. Recover if the radio stays up but the scale
    // stops responding. Traffic always extends this deadline, including stored batches.
    private func waitForData() {
        schedule(after: 180) { $0.retry(error: false) }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if peripheral === scale && peripheral.state == .disconnected { retry(error: false) }
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if peripheral === scale && peripheral.state == .disconnected { retry(error: true) }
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
            awaitingConsent = true
            state = "connecting"
            schedule(after: 15) { $0.retry(error: true) }
            write(data, to: control)
        } else {
            state = "pin"
            schedule(after: 120) { $0.retry(error: false) }
            write(Data([0x10 + UInt8(slot)]), to: displayCode)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral === scale, error != nil else { return }
        if characteristic.uuid == control { retry(error: true) }
        if characteristic.uuid == currentTime { NSLog("Waage hat die Uhrzeit nicht angenommen.") }
        if characteristic.uuid == measure { status.issue = "request" }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard peripheral === scale, error == nil, let data = characteristic.value, let slot = settings.slot else { return }
        if characteristic.uuid == control {
            guard awaitingConsent, data.count >= 3, data.starts(with: [0x20, 0x02]) else { return }
            awaitingConsent = false
            guard data[2] == 1 else {
                if data[2] == 5 { state = "denied"; disconnect() }
                else { retry(error: true) }
                return
            }
            waitForData()
            authorized = true
            state = "ready"
            // Some scales start sending stored measurements while the consent
            // indication is still in flight. Release them only on this slot's success.
            for packet in earlyPackets { accept(packet.data, body: packet.body, slot: slot) }
            earlyPackets.removeAll()
            // The scale can start counting at midnight after a battery change. Set its
            // local time before requesting a fresh reading. Do not redate stored records.
            write(SBF72.clock(), to: currentTime)
            write(Data([0]), to: measure)
        } else if characteristic.uuid == weight || characteristic.uuid == composition {
            let body = characteristic.uuid == composition
            if authorized {
                accept(data, body: body, slot: slot)
            } else if awaitingConsent && earlyPackets.count < 90 {
                earlyPackets.append((data, body))
            }
        }
    }

    private func accept(_ data: Data, body: Bool, slot: Int) {
        waitForData()
        do {
            if let row = try decoder.decode(data, body: body, slot: slot) {
                if row.weight != nil { status.receivedAt = now; status.issue = nil }
                state = "ready"
                received?(row)
            } else if !body {
                status.issue = "slot"
            }
        } catch {
            state = "invalid"
            status.issue = "invalid"
            let header = data.prefix(body ? 2 : 1)
            NSLog("Unbekanntes Messformat: %@, %d Bytes, Flags %@", body ? "2A9C" : "2A9D",
                  data.count, header.map { String(format: "%02x", $0) }.joined())
        }
    }
}
