import { MinecraftWhitelistEntryModel } from "../minecraftWhitelistModels";
import { resolveMinecraftProfile } from "./mojangClient";
import {
  getMinecraftWhitelistFromServer,
  sendPterodactylCommand,
} from "./pterodactylClient";
import {
  MinecraftWhitelistDisplay,
  MinecraftWhitelistDisplayEntry,
  MongoError,
  RemoveWhitelistResult,
  WhitelistResult,
} from "./minecraftWhitelistTypes";

const MAX_WHITELISTED_USERS_PER_DISCORD_USER = 3;

function isDuplicateKeyError(err: unknown) {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as MongoError).code === 11000
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function addMinecraftUserToWhitelist(
  username: string,
  discordUserId: string,
  discordUsername: string,
): Promise<WhitelistResult> {
  const profile = await resolveMinecraftProfile(username);
  const existingEntry = await MinecraftWhitelistEntryModel.findOne({
    minecraftUuid: profile.id,
  });

  if (existingEntry) {
    return {
      status: "already_whitelisted",
      username: existingEntry.minecraftUsername,
      whitelistedByDiscordUserId: existingEntry.discordUserId,
    };
  }

  const serverWhitelist = await getMinecraftWhitelistFromServer();

  if (
    serverWhitelist.some(
      (whitelistedUsername) =>
        whitelistedUsername.toLowerCase() === profile.name.toLowerCase(),
    )
  ) {
    return {
      status: "already_whitelisted",
      username: profile.name,
    };
  }

  const whitelistCount = await MinecraftWhitelistEntryModel.countDocuments({
    discordUserId,
  });

  if (whitelistCount >= MAX_WHITELISTED_USERS_PER_DISCORD_USER) {
    return {
      status: "limit_reached",
      maxWhitelistCount: MAX_WHITELISTED_USERS_PER_DISCORD_USER,
    };
  }

  const entry = new MinecraftWhitelistEntryModel({
    discordUserId,
    discordUsername,
    minecraftUuid: profile.id,
    minecraftUsername: profile.name,
    createdAt: new Date(),
  });

  try {
    await entry.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return {
        status: "already_whitelisted",
        username: profile.name,
        whitelistedByDiscordUserId: discordUserId,
      };
    }

    throw err;
  }

  try {
    await sendPterodactylCommand(`whitelist add ${profile.name}`);
  } catch (err) {
    await MinecraftWhitelistEntryModel.deleteOne({ _id: entry._id });
    throw err;
  }

  return {
    status: "added",
    username: profile.name,
    remainingSlots:
      MAX_WHITELISTED_USERS_PER_DISCORD_USER - whitelistCount - 1,
  };
}

export async function removeMinecraftUserFromWhitelist(
  username: string,
  discordUserId: string,
): Promise<RemoveWhitelistResult> {
  const entry = await MinecraftWhitelistEntryModel.findOne({
    discordUserId,
    minecraftUsername: new RegExp(`^${escapeRegExp(username)}$`, "i"),
  });

  if (!entry) {
    return {
      status: "not_found",
      username,
    };
  }

  await sendPterodactylCommand(`whitelist remove ${entry.minecraftUsername}`);
  await MinecraftWhitelistEntryModel.deleteOne({ _id: entry._id });

  return {
    status: "removed",
    username: entry.minecraftUsername,
  };
}

export async function getWhitelistedUsersForDiscordUser(discordUserId: string) {
  return MinecraftWhitelistEntryModel.find({ discordUserId })
    .sort({ minecraftUsername: 1 })
    .exec();
}

export async function getAllWhitelistedUsers() {
  return MinecraftWhitelistEntryModel.find({})
    .sort({ minecraftUsername: 1 })
    .exec();
}

export async function getMinecraftWhitelistDisplay() {
  const trackedEntries = await getAllWhitelistedUsers();
  const trackedEntriesByUsername = new Map(
    trackedEntries.map((entry) => [
      entry.minecraftUsername.toLowerCase(),
      entry.discordUserId,
    ]),
  );

  try {
    const serverWhitelist = await getMinecraftWhitelistFromServer();

    return {
      entries: serverWhitelist
        .sort((firstUsername, secondUsername) =>
          firstUsername.localeCompare(secondUsername),
        )
        .map(
          (minecraftUsername): MinecraftWhitelistDisplayEntry => ({
            minecraftUsername,
            whitelistedByDiscordUserId: trackedEntriesByUsername.get(
              minecraftUsername.toLowerCase(),
            ),
          }),
        ),
      source: "server",
    } satisfies MinecraftWhitelistDisplay;
  } catch (err) {
    return {
      entries: trackedEntries.map(
        (entry): MinecraftWhitelistDisplayEntry => ({
          minecraftUsername: entry.minecraftUsername,
          whitelistedByDiscordUserId: entry.discordUserId,
        }),
      ),
      errorMessage: err instanceof Error ? err.message : String(err),
      source: "tracked",
    } satisfies MinecraftWhitelistDisplay;
  }
}
