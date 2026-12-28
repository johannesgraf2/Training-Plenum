import Foundation

let folder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".trainingplenum-sanitas")
do {
    let agent = try Delivery(folder: folder)
    agent.sync()
    withExtendedLifetime(agent) { RunLoop.main.run() }
} catch {
    NSLog("Konfiguration oder Puffer des Waagen-Dienstes nicht lesbar.")
    exit(1)
}
