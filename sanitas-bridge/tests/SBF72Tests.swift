import Foundation

@main
struct Tests {
    static func main() throws {
        func word(_ value: Int) -> [UInt8] { [UInt8(value & 255), UInt8(value >> 8)] }
        let stamp = word(2026) + [1, 17, 7, 42, 3]
        let user: [UInt8] = stamp + [3]
        let kg = [UInt8(14)] + word(14700) + user + word(237) + word(1760)
        let lb = [UInt8(7)] + word(16000) + user
        let body = word(0x31e) + word(162) + user + word(6900) + word(424) + word(8500) + word(4500)
        let part1 = word(0x1016) + word(162) + user + word(424)
        let part2 = word(0x1100) + word(162) + word(8500)

        precondition(SBF72.matches("Sanitas SBF 72") && SBF72.matches("SBF72") && !SBF72.matches("SBF720"))
        precondition(!SBF72.matches("SBF73") && !SBF72.matches("BF720"))
        precondition(SBF72.consent(slot: 3, pin: "0369") == Data([2, 3, 0x71, 1]))
        precondition(SBF72.consent(slot: 9, pin: "0000") == nil)
        var decoder = SBF72()
        let berlin = TimeZone(identifier: "Europe/Berlin")!
        let iso = ISO8601DateFormatter()
        let winter = iso.date(from: "2026-12-28T16:05:47Z")!
        let summer = iso.date(from: "2026-06-27T23:15:34Z")!
        precondition(SBF72.clock(winter, zone: berlin) == Data(word(2026) + [12, 28, 17, 5, 47, 1, 0, 0]))
        precondition(SBF72.clock(summer, zone: berlin) == Data(word(2026) + [6, 28, 1, 15, 34, 7, 0, 0]))
        let w = try decoder.decode(Data(kg), body: false, slot: 3)!
        let compact = word(0x398) + word(162) + word(6900) + word(424) + word(11500) + word(8500) + word(4500)
        let received = testReconnection(weight: Data(kg), body: Data(compact))
        let follow = try decoder.decode(Data(compact), body: true, slot: 3)!
        precondition(received == [w, follow, w])
        precondition(follow.at == w.at && follow.slot == 3 && follow.waterKg == 42.5 && follow.fat == 16.2)
        precondition((try? decoder.decode(Data(compact), body: true, slot: 3)) == nil)
        _ = try decoder.decode(Data(kg), body: false, slot: 3)
        _ = try decoder.decode(Data(kg), body: false, slot: 2)
        precondition((try? decoder.decode(Data(compact), body: true, slot: 3)) == nil)
        let imperial = try decoder.decode(Data(lb), body: false, slot: 3)!
        let analysis = try decoder.decode(Data(body), body: true, slot: 3)!
        precondition(w.weight == 73.5 && w.bmi == 23.7 && w.slot == 3 && w.at == analysis.at)
        precondition(imperial.weight == 72.575)
        precondition(analysis.fat == 16.2 && analysis.waterKg == 42.5 && analysis.muscle == 42.4 && analysis.bmr == 1649)
        let partial = try decoder.decode(Data(part1), body: true, slot: 3)
        let whole = try decoder.decode(Data(part2), body: true, slot: 3)
        precondition(partial == nil && whole?.at == w.at && whole?.waterKg == 42.5 && whole?.muscle == 42.4)
        let other = try decoder.decode(Data(kg), body: false, slot: 4)
        let guest = try decoder.decode(Data([6, 12, 32] + stamp + [255]), body: false, slot: 3)
        precondition(other == nil && guest == nil)
        let invalid: [([UInt8], Bool)] = [
            (part2, true), (Array(kg.dropLast()), false), ([0, 12, 32], false),
            ([6, 0xff, 0xff] + user, false), ([6, 12, 32] + word(2025) + [2, 29, 0, 0, 0, 3], false),
            (word(0x400) + word(161) + word(12000), true)
        ]
        for (frame, isBody) in invalid {
            do {
                _ = try decoder.decode(Data(frame), body: isBody, slot: 3)
                preconditionFailure("Accepted an invalid packet")
            } catch SBF72.Invalid.packet {}
        }

        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: file) }
        let queue = Outbox(link: "a", records: [w, analysis])
        try queue.save(file)
        var restarted = try Outbox.load(file)
        precondition(restarted.records == [w, analysis])
        restarted.confirm(sent: 1, for: "a")
        precondition(restarted.records == [analysis])
        restarted.confirm(sent: 0, for: "b")
        precondition(restarted.records.isEmpty && restarted.link == "b")
        if CommandLine.arguments.contains("--fixture") {
            print(String(decoding: try JSONEncoder().encode(received), as: UTF8.self))
        } else {
            print("OK: SBF 72 reconnection, consent, measurements, profile filter, split packets and offline delivery")
        }
    }
}
