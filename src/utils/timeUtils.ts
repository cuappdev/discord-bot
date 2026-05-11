/**
 * A console.log wrapper which logs the current Eastern time to stdout
 * @param logData data to log
 */
export const logWithTime = (logData: string) => {
  const est = new Date().toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  console.log(`${est} ET: ${logData}`);
};
