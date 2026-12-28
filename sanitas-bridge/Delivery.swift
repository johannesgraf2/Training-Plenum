import Foundation

struct Outbox: Codable {
    var link: String?
    var records: [Reading] = []

    static func load(_ file: URL) throws -> Outbox {
        if !FileManager.default.fileExists(atPath: file.path) { return Outbox() }
        return try JSONDecoder().decode(Outbox.self, from: Data(contentsOf: file))
    }

    func save(_ file: URL) throws {
        try JSONEncoder().encode(self).write(to: file, options: .atomic)
    }

    mutating func confirm(sent: Int, for current: String?) {
        if current == link { records.removeFirst(sent) }
        else { self = Outbox(link: current) } // revoked or replaced binding
    }
}

private struct Report: Encodable {
    let state: String
    let radio: RadioStatus
    let devices: [UUID]
    let link: String?
    let records: [Reading]
}

final class Delivery: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    private let radio = Radio()
    private let file: URL
    private let token: String
    private var outbox: Outbox
    private var busy = false
    private var next: Timer?
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.connectionProxyDictionary = [:]
        config.timeoutIntervalForResource = 8
        return URLSession(configuration: config, delegate: self, delegateQueue: .main)
    }()

    init(folder: URL) throws {
        file = folder.appendingPathComponent("outbox.json")
        token = try String(contentsOf: folder.appendingPathComponent("token"), encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        outbox = try Outbox.load(file)
        super.init()
        radio.changed = { [weak self] in
            DispatchQueue.main.async { self?.sync() }
        }
        radio.received = { [weak self] row in
            guard let self else { return }
            self.outbox.records.append(row)
            self.persist()
            self.sync()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    private func persist() {
        do { try outbox.save(file) }
        catch { NSLog("Lokaler Puffer konnte nicht gespeichert werden.") }
    }

    func sync() {
        guard !busy else { return }
        busy = true
        next?.invalidate()
        let report = Report(state: radio.state, radio: radio.status, devices: radio.devices, link: outbox.link,
                            records: Array(outbox.records.prefix(100)))
        var request = URLRequest(url: URL(string: "http://127.0.0.1:5000/api/scale/bridge")!)
        request.httpMethod = "POST"
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONEncoder().encode(report)
        session.dataTask(with: request) { [weak self] data, response, _ in
            guard let self else { return }
            self.busy = false
            var delay = 5.0
            if (response as? HTTPURLResponse)?.statusCode == 200, let data,
               let config = try? JSONDecoder().decode(Settings.self, from: data) {
                if !report.records.isEmpty || config.link != self.outbox.link {
                    self.outbox.confirm(sent: report.records.count, for: config.link)
                    self.persist()
                }
                self.radio.apply(config)
                if config.search || self.radio.state == "pin" || self.radio.state == "connecting" { delay = 1 }
                else if config.device != nil { delay = 10 }
                if !self.outbox.records.isEmpty || self.radio.state != report.state || self.radio.devices != report.devices { delay = 0.1 }
            }
            self.next = Timer.scheduledTimer(withTimeInterval: delay, repeats: false) { [weak self] _ in self?.sync() }
        }.resume()
    }
}
