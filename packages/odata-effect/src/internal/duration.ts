import * as Duration from "effect/Duration"
import * as Option from "effect/Option"

/** @internal */
export const parseIsoDuration = (value: string): Option.Option<Duration.Duration> => {
  const match = value.match(
    /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/
  )
  if (!match || value.endsWith("P") || value.endsWith("T")) {
    return Option.none()
  }
  const sign = match[1] ? -1 : 1
  const days = match[2] ? Number(match[2]) : 0
  const hours = match[3] ? Number(match[3]) : 0
  const minutes = match[4] ? Number(match[4]) : 0
  const seconds = match[5] ? Number(match[5]) : 0
  const millis = sign * ((((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000)
  return Number.isFinite(millis) ? Option.some(Duration.millis(millis)) : Option.none()
}

/** @internal */
export const formatIsoDuration = (duration: Duration.Duration): string => {
  if (!Duration.isFinite(duration)) {
    return "PT0S"
  }
  const totalMillis = Duration.toMillis(duration)
  const sign = totalMillis < 0 ? "-" : ""
  let remainingMillis = Math.abs(totalMillis)

  const days = Math.floor(remainingMillis / 86_400_000)
  remainingMillis -= days * 86_400_000
  const hours = Math.floor(remainingMillis / 3_600_000)
  remainingMillis -= hours * 3_600_000
  const minutes = Math.floor(remainingMillis / 60_000)
  remainingMillis -= minutes * 60_000

  const seconds = remainingMillis / 1000
  const secondText = Number.isInteger(seconds) ? String(seconds) : String(seconds).replace(/\.?0+$/, "")
  const datePart = days > 0 ? `${days}D` : ""
  const timePart = [
    hours > 0 ? `${hours}H` : "",
    minutes > 0 ? `${minutes}M` : "",
    seconds > 0 || (days === 0 && hours === 0 && minutes === 0) ? `${secondText}S` : ""
  ].join("")

  return `${sign}P${datePart}${timePart ? `T${timePart}` : ""}`
}
