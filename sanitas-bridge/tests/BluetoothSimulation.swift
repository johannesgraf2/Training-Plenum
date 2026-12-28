// These local test types replace only the hardware objects in the test executable.
// test-mac.sh separately checks the production app with Apple's real delegate protocols.
import CoreBluetooth
import Foundation

enum CBManager { static let authorization = CBManagerAuthorization.allowedAlways }
protocol CBCentralManagerDelegate {}
protocol CBPeripheralDelegate {}

final class CBCentralManager {
    static weak var current: CBCentralManager?
    var state = CBManagerState.poweredOn
    var isScanning = false
    var cached: CBPeripheral?
    var attempts: [UUID] = []
    var cancelled = 0

    init(delegate: Radio, queue: DispatchQueue, options: [String: Bool]) { Self.current = self }
    func scanForPeripherals(withServices services: [CBUUID]?) { isScanning = true }
    func stopScan() { isScanning = false }
    func retrievePeripherals(withIdentifiers ids: [UUID]) -> [CBPeripheral] {
        guard let cached, ids.contains(cached.identifier) else { return [] }
        return [cached]
    }
    func connect(_ device: CBPeripheral) {
        attempts.append(device.identifier)
        device.state = .connecting
    }
    func cancelPeripheralConnection(_ device: CBPeripheral) {
        cancelled += 1
        device.state = .disconnected
    }
}

final class CBCharacteristic {
    let uuid: CBUUID
    let properties: CBCharacteristicProperties = [.write, .indicate]
    var isNotifying = false
    var value: Data?
    init(_ uuid: String) { self.uuid = CBUUID(string: uuid) }
}

final class CBService {
    let uuid = CBUUID(string: "181D")
    let characteristics: [CBCharacteristic]? = ["2A9F", "2A9D", "2A9C", "2A2B", "0006"].map(CBCharacteristic.init)
}

final class CBPeripheral {
    let identifier: UUID
    init(_ identifier: UUID = UUID()) { self.identifier = identifier }
    let name: String? = "SBF72"
    var state = CBPeripheralState.disconnected
    weak var delegate: Radio?
    let services: [CBService]? = [CBService()]
    var writes: [String] = []
    func discoverServices(_ ids: [CBUUID]) {}
    func discoverCharacteristics(_ ids: [CBUUID], for service: CBService) {}
    func setNotifyValue(_ enabled: Bool, for item: CBCharacteristic) { item.isNotifying = enabled }
    func writeValue(_ data: Data, for item: CBCharacteristic, type: CBCharacteristicWriteType) {
        writes.append(item.uuid.uuidString)
    }
    func send(_ id: String, _ bytes: Data) {
        let item = services![0].characteristics!.first { $0.uuid == CBUUID(string: id) }!
        item.value = bytes
        delegate?.peripheral(self, didUpdateValueFor: item, error: nil)
    }
}

func testReconnection(weight: Data, body: Data) -> [Reading] {
    let radio = Radio()
    let own = CBPeripheral(), other = CBPeripheral()
    var readings: [Reading] = []
    radio.received = { readings.append($0) }
    let linked = Settings(search: false, link: "one", device: own.identifier, slot: 3, pin: "0369")
    radio.apply(linked)
    let mac = CBCentralManager.current!
    mac.cached = own
    radio.centralManagerDidUpdateState(mac)
    func advertise(_ device: CBPeripheral) {
        radio.centralManager(mac, didDiscover: device, advertisementData: [:], rssi: -58)
    }
    func completeConnection() {
        own.state = .connected
        radio.centralManager(mac, didConnect: own)
        precondition(!mac.isScanning)
        radio.peripheral(own, didDiscoverServices: nil)
        let service = own.services![0]
        radio.peripheral(own, didDiscoverCharacteristicsFor: service, error: nil)
        for item in service.characteristics! where item.isNotifying {
            radio.peripheral(own, didUpdateNotificationStateFor: item, error: nil)
        }
        precondition(own.writes.last == "2A9F")
    }
    let consent = Data([0x20, 2, 1])

    // Reproduce the observed failure: no callback ever arrives for the cached device.
    precondition(mac.isScanning && mac.attempts == [own.identifier])
    for round in 1...4 {
        radio.timeout!.fire()
        precondition(mac.cancelled == round && mac.isScanning && radio.status.scans == round + 1)
        advertise(other)
        precondition(mac.attempts.count == round && other.writes.isEmpty && radio.status.otherAt != nil)
        if round < 4 { radio.timeout!.fire() }
    }

    // Only the saved identity may request consent. An early stored value waits for it.
    advertise(own)
    let deadline = radio.timeout!
    precondition(radio.state == "connecting" && mac.attempts.count == 5)
    completeConnection()
    own.send("2A9D", weight)
    precondition(readings.isEmpty)
    own.send("2A9F", consent)
    own.send("2A9C", body)
    deadline.fire()
    precondition(radio.state == "ready" && !deadline.isValid && readings.count == 2)
    precondition(readings[0].weight != nil && readings[1].fat != nil && radio.status.receivedAt != nil)

    // Sleep, a missed connection, then a later advertisement during the cached attempt.
    own.state = .disconnected
    radio.centralManager(mac, didDisconnectPeripheral: own, error: nil)
    precondition(mac.isScanning)
    advertise(own)
    radio.timeout!.fire()
    precondition(radio.state == "error" && radio.status.issue == "connect")
    radio.timeout!.fire()
    radio.timeout!.fire()
    let pending = radio.timeout!
    let attempts = mac.attempts.count
    advertise(own)
    pending.fire()
    precondition(mac.attempts.count == attempts && own.state == .connecting)
    completeConnection()
    own.send("2A9F", consent)
    let idle = radio.timeout!
    own.send("2A9D", weight)
    idle.fire()
    precondition(readings.count == 3 && radio.state == "ready" && !idle.isValid)

    // Recover without the cache after Bluetooth is switched off and back on.
    mac.state = .poweredOff
    mac.isScanning = false
    own.state = .disconnected
    radio.centralManagerDidUpdateState(mac)
    precondition(radio.state == "off" && radio.timeout == nil)
    mac.cached = nil
    mac.state = .poweredOn
    radio.centralManagerDidUpdateState(mac)
    precondition(mac.isScanning)
    let stale = CBPeripheral(own.identifier)
    mac.cached = stale
    radio.timeout!.fire()
    radio.timeout!.fire()
    precondition(stale.state == .connecting)
    advertise(own)
    radio.centralManager(mac, didFailToConnect: stale, error: nil)
    precondition(own.state == .connecting && stale.state == .disconnected)
    completeConnection()
    own.send("2A9D", weight)
    own.send("2A9F", Data([0x20, 2, 5]))
    precondition(radio.state == "denied" && radio.timeout == nil && readings.count == 3)
    precondition(Set(mac.attempts) == [own.identifier] && other.writes.isEmpty)
    radio.apply(Settings(search: false))
    precondition(radio.state == "idle" && !mac.isScanning && radio.status.receivedAt == nil)
    return readings
}
