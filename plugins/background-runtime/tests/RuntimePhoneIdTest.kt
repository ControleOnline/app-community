// Plain JVM check of RuntimePhoneId (app-community#2129), without Android:
//   node scripts/tests/background-runtime-jvm.cjs
package test.background

private var failures = 0

private fun check(name: String, actual: Any?, expected: Any?) {
  if (actual != expected) {
    failures++
    println("FAIL $name: expected <$expected>, got <$actual>")
  } else {
    println("ok   $name")
  }
}

private const val A = "6f1c2a4e-8b3d-4e5f-9a7b-1c2d3e4f5a6b"
private const val B = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"

fun main() {
  // normalize
  check("normalize lower-cases a UUID", RuntimePhoneId.normalize(" ${A.uppercase()} "), A)
  check("normalize refuses garbage", RuntimePhoneId.normalize("ok"), "")
  check("normalize refuses null", RuntimePhoneId.normalize(null), "")
  check("create makes a valid id", RuntimePhoneId.normalize(RuntimePhoneId.create()).length, 36)

  // creation and adoption by the leader
  check("leader keeps its own id", RuntimePhoneId.resolveLeader(A, B, listOf(B)) { error("no new id") }, A)
  check("leader adopts the offered id", RuntimePhoneId.resolveLeader("", B, listOf(A)) { error("no new id") }, B)
  check("leader adopts a registration id", RuntimePhoneId.resolveLeader("", "bad", listOf("", A, B)) { error("no new id") }, A)
  check("leader creates one at last", RuntimePhoneId.resolveLeader("", "", emptyList()) { B }, B)

  // answer of the phone-id message
  check("reply is one JSON line", RuntimePhoneId.reply(A), "{\"phoneId\":\"$A\"}")
  check("reply round-trips", RuntimePhoneId.parseReply(RuntimePhoneId.reply(A)), A)
  check("reply with spaces", RuntimePhoneId.parseReply("{ \"phoneId\" : \"${A.uppercase()}\" }"), A)
  check("older leader answer ok gives nothing", RuntimePhoneId.parseReply("ok"), "")
  check("no answer gives nothing", RuntimePhoneId.parseReply(null), "")
  check("bad id in the answer gives nothing", RuntimePhoneId.parseReply("{\"phoneId\":\"x\"}"), "")

  if (failures > 0) {
    println("$failures failure(s)")
    kotlin.system.exitProcess(1)
  }
  println("all passed")
}
