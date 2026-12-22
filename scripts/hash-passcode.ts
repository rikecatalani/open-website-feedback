/*
 * Prints the passcodeHash for a project that requires a passcode:
 *
 *   pnpm hash:passcode
 *
 * Asks for the passcode without echoing it (or reads RC_PASSCODE). Put the
 * printed `scrypt$…` value in the project's passcodeHash. The passcode itself
 * is never stored; share it with reviewers yourself.
 */
import { askPasscodeHash } from "../apps/api/src/ask-passcode.js"

const hash = await askPasscodeHash()
if (!hash) {
  console.error("Use a passcode of at least 8 characters.")
  process.exit(1)
}
console.log(hash)
