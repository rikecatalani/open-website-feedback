import { createInterface } from "node:readline/promises"
import { hashPasscode } from "./passcode.js"

/** Asks for a passcode without showing it (or reads RC_PASSCODE) and returns its `scrypt$…` value. Null: too short. */
export async function askPasscodeHash(): Promise<string | null> {
  let passcode = process.env.RC_PASSCODE
  if (!passcode) {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    const out = rl as unknown as { _writeToOutput?: (s: string) => void }
    const typed = rl.question("Passcode: ")
    out._writeToOutput = () => undefined
    passcode = await typed
    rl.close()
    process.stdout.write("\n")
  }
  passcode = passcode.trim()
  return passcode.length < 8 ? null : hashPasscode(passcode)
}
