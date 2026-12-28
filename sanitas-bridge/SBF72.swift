import Foundation

// Bluetooth SIG Weight Measurement (2A9D) and Body Composition Measurement (2A9C).
// The scale's wall clock is local. Convert once, before a possible offline retry.
struct Reading: Codable, Equatable {
    let at: Int
    let slot: Int
    var weight: Double?
    var bmi: Double?
    var fat: Double?
    var muscle: Double?
    var waterKg: Double?
    var bmr: Double?
}

private struct Bytes {
    let data: [UInt8]
    var offset = 0

    mutating func byte() throws -> Int {
        guard offset < data.count else { throw SBF72.Invalid.packet }
        defer { offset += 1 }
        return Int(data[offset])
    }

    mutating func word() throws -> Int { try byte() | (byte() << 8) }

    mutating func timestamp() throws -> Int {
        let calendar = Calendar(identifier: .gregorian)
        let fields = try DateComponents(year: word(), month: byte(), day: byte(), hour: byte(), minute: byte(), second: byte())
        guard fields.isValidDate(in: calendar), let date = calendar.date(from: fields),
              date.timeIntervalSince1970 >= 1577836800, date.timeIntervalSinceNow <= 300 else {
            throw SBF72.Invalid.packet
        }
        return Int(date.timeIntervalSince1970)
    }
}

struct SBF72 {
    enum Invalid: Error { case packet }
    private var first: (flags: Int, fat: Int, reading: Reading)?

    private var precedingWeight: (at: Int, slot: Int, received: TimeInterval)?

    // Current Time Service uses local calendar fields and Monday = 1.
    static func clock(_ now: Date = Date(), zone: TimeZone = .current) -> Data {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = zone
        let date = calendar.dateComponents([.year, .month, .day, .hour, .minute, .second, .weekday], from: now)
        let year = date.year!
        let weekday = ((date.weekday! + 5) % 7) + 1
        return Data([year & 255, year >> 8, date.month!, date.day!, date.hour!, date.minute!,
                     date.second!, weekday, 0, 0].map { UInt8($0) })
    }

    static func matches(_ name: String) -> Bool {
        name.uppercased().range(of: #"SBF[ -]?72(?![0-9])"#, options: .regularExpression) != nil
    }

    static func consent(slot: Int, pin: String) -> Data? {
        guard (1...8).contains(slot), pin.count == 4, let n = UInt16(pin), n < 10000 else { return nil }
        return Data([2, UInt8(slot), UInt8(n & 255), UInt8(n >> 8)])
    }

    mutating func decode(_ data: Data, body: Bool, slot: Int) throws -> Reading? {
        var input = Bytes(data: Array(data))
        let previous = precedingWeight
        precedingWeight = nil
        let pending = first
        first = nil
        let flags = try body ? input.word() : input.byte()
        let main = try input.word()
        guard flags < (body ? 0x2000 : 0x10), main != 0xffff else { throw Invalid.packet }
        let kg = flags & 1 == 0 ? 0.005 : 0.01 * 0.45359237
        func mass(_ raw: Int) -> Double { (Double(raw) * kg * 1000).rounded() / 1000 }
        let split = flags & 0x1000 != 0
        let continuation = split && flags & 6 == 0
        var reading: Reading
        if continuation {
            // The second indication repeats the fat value and units, but has no user or date.
            guard let prior = pending, prior.fat == main, prior.reading.slot == slot,
                  (prior.flags ^ flags) & 1 == 0, prior.flags & flags & 0x0ff8 == 0 else { throw Invalid.packet }
            reading = prior.reading
        } else if body && !split && flags & 0x0406 == 0 {
            // The SBF sends 2A9D with slot and date, immediately followed by a compact
            // 2A9C (e.g. 0x0398) with neither. Consume that context once, in this connection only.
            guard let previous, previous.slot == slot,
                  ProcessInfo.processInfo.systemUptime - previous.received < 5 else { throw Invalid.packet }
            reading = Reading(at: previous.at, slot: slot)
        } else {
            guard flags & 6 == 6 else { throw Invalid.packet }
            let at = try input.timestamp()
            guard try input.byte() == slot else { return nil }
            reading = Reading(at: at, slot: slot)
        }
        if body {
            if (1...1000).contains(main) { reading.fat = Double(main) / 10 }
            for bit in 3...11 where flags & (1 << bit) != 0 {
                let raw = try input.word()
                guard raw != 0xffff && raw > 0 else { continue }
                switch bit {
                case 3: reading.bmr = (Double(raw) / 4.184).rounded()
                case 4 where raw <= 1000: reading.muscle = Double(raw) / 10
                case 8: reading.waterKg = mass(raw)
                case 10: reading.weight = mass(raw)
                default: break  // skip optional masses, impedance and height in wire order
                }
            }
        } else {
            reading.weight = mass(main)
            if flags & 8 != 0 {
                let bmi = try input.word()
                if (10...1500).contains(bmi) { reading.bmi = Double(bmi) / 10 }
                _ = try input.word() // height
            }
        }
        guard input.offset == input.data.count else { throw Invalid.packet }
        if let weight = reading.weight, !(20...180).contains(weight) { throw Invalid.packet }
        if split && !continuation {
            first = (flags, main, reading)
            return nil
        }
        if !body {
            precedingWeight = (reading.at, slot, ProcessInfo.processInfo.systemUptime)
        } else if reading.weight == nil && reading.fat == nil && reading.muscle == nil &&
                  reading.waterKg == nil && reading.bmr == nil {
            return nil
        }
        return reading
    }
}
