import Darwin
import Foundation

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(EXIT_FAILURE)
}

let arguments = CommandLine.arguments
guard arguments.count == 3 else {
    fail("Uso: publish-app.swift <app temporal> <app final>")
}

let source = arguments[1]
let destination = arguments[2]
// Unlike mv, this neither replaces an existing entry nor recurses into it,
// even if it appeared after the installer's preflight check.
if renamex_np(source, destination, UInt32(RENAME_EXCL)) != 0 {
    let error = errno
    if error == EEXIST || error == ENOTEMPTY {
        fail("Ya existe \(destination). Mové esa app, archivo o enlace manualmente antes de volver a instalar.")
    }
    fail("No se pudo instalar en \(destination): \(String(cString: strerror(error)))")
}
