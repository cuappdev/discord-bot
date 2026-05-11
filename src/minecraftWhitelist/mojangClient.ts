import { MinecraftProfile } from "./minecraftWhitelistTypes";

const MINECRAFT_USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;

export function isValidMinecraftUsername(username: string) {
  return MINECRAFT_USERNAME_REGEX.test(username);
}

export async function resolveMinecraftProfile(username: string) {
  if (!isValidMinecraftUsername(username)) {
    throw new Error(
      "Minecraft usernames must be 3-16 characters and can only contain letters, numbers, and underscores.",
    );
  }

  const response = await fetch(
    `https://api.mojang.com/users/profiles/minecraft/${username}`,
  );

  if (response.status === 204 || response.status === 404) {
    throw new Error(`Could not find a Minecraft user named ${username}.`);
  }

  if (!response.ok) {
    const responseBody = await response.text();
    throw new Error(
      `Mojang returned ${response.status} ${response.statusText}${
        responseBody ? `: ${responseBody}` : ""
      }`,
    );
  }

  return (await response.json()) as MinecraftProfile;
}
