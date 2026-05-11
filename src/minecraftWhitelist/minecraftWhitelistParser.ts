export function parseMinecraftWhitelistOutput(output: string) {
  const ansiEscapeRegex = new RegExp(
    `${String.fromCharCode(27)}\\[[0-9;]*m`,
    "g",
  );
  const cleanOutput = output
    .replace(ansiEscapeRegex, "")
    .replace(/§[0-9A-FK-OR]/gi, "");

  if (/there are no whitelisted players/i.test(cleanOutput)) {
    return [];
  }

  const match = cleanOutput.match(/whitelisted player(?:\(s\)|s):\s*(.*)$/i);

  if (!match) {
    return undefined;
  }

  return match[1]
    .split(",")
    .map((username) => username.trim())
    .filter(Boolean);
}
