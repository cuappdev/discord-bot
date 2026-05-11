import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import {
  addMinecraftUserToWhitelist,
  getMinecraftWhitelistDisplay,
  MinecraftWhitelistDisplayEntry,
  getWhitelistedUsersForDiscordUser,
  removeMinecraftUserFromWhitelist,
} from "./minecraftWhitelist";
import { MinecraftWhitelistDisplayMessageModel } from "./minecraftWhitelistModels";
import { logWithTime } from "./utils/timeUtils";

const WHITELIST_COMMAND_NAME = "whitelist";
const UNWHITELIST_COMMAND_NAME = "unwhitelist";

type WhitelistDisplayChannel = {
  id: string;
  messages: {
    fetch: (messageId: string) => Promise<{
      edit: (payload: WhitelistDisplayPayload) => Promise<unknown>;
    }>;
  };
  send: (payload: WhitelistDisplayPayload) => Promise<{ id: string }>;
};

type WhitelistDisplayPayload = {
  content: string;
  embeds: [];
};

const whitelistCommand = new SlashCommandBuilder()
  .setName(WHITELIST_COMMAND_NAME)
  .setDescription("Add a Minecraft user to the server whitelist.")
  .addStringOption((option) =>
    option
      .setName("username")
      .setDescription("Minecraft username to whitelist")
      .setRequired(true),
  );

const unwhitelistCommand = new SlashCommandBuilder()
  .setName(UNWHITELIST_COMMAND_NAME)
  .setDescription("Remove one of your Minecraft users from the whitelist.")
  .addStringOption((option) =>
    option
      .setName("username")
      .setDescription("Minecraft username to remove from the whitelist")
      .setRequired(true)
      .setAutocomplete(true),
  );

const discordbot = new Client({ intents: [GatewayIntentBits.Guilds] });

function getWhitelistDisplayContent(
  display: Awaited<ReturnType<typeof getMinecraftWhitelistDisplay>>,
) {
  const { entries } = display;
  const sourceNote =
    display.source === "tracked"
      ? [
          "",
          "_Could not read the live server whitelist, so this is showing tracked bot entries only._",
        ]
      : [];

  if (!entries.length) {
    return [
      "**mc.cuapp.dev Whitelist**",
      "",
      "No Minecraft usernames are whitelisted yet.",
      ...sourceNote,
      "",
      "**Usage**",
      "- `/whitelist username: <minecraft username>`",
      "- `/unwhitelist username: <minecraft username>`",
    ].join("\n");
  }

  const rows = entries.map(
    (entry: MinecraftWhitelistDisplayEntry, index: number) =>
      `${index + 1}. \`${entry.minecraftUsername}\` - whitelisted by ${
        entry.whitelistedByDiscordUserId
          ? `<@${entry.whitelistedByDiscordUserId}>`
          : "unknown"
      }`,
  );

  return [
    `**mc.cuapp.dev Whitelist** (${entries.length})`,
    "",
    ...rows,
    ...sourceNote,
    "",
    "**Usage**",
    "- `/whitelist username:<minecraft username>`",
    "- `/unwhitelist username:<minecraft username>`",
  ].join("\n");
}

async function updateWhitelistDisplay(
  interaction: ChatInputCommandInteraction,
) {
  const channel = interaction.channel;

  if (!channel || !channel.isTextBased()) {
    return;
  }

  if (!("send" in channel) || !("messages" in channel)) {
    return;
  }

  const display = await getMinecraftWhitelistDisplay();

  if (display.source === "tracked" && display.errorMessage) {
    logWithTime(
      `Could not fetch live Minecraft whitelist; falling back to tracked entries: ${display.errorMessage}`,
    );
  }

  const displayPayload = {
    content: getWhitelistDisplayContent(display),
    embeds: [],
  } satisfies WhitelistDisplayPayload;
  const displayChannel = channel as unknown as WhitelistDisplayChannel;
  const existingDisplay = await MinecraftWhitelistDisplayMessageModel.findOne({
    channelId: channel.id,
  });

  if (existingDisplay) {
    try {
      const message = await displayChannel.messages.fetch(
        existingDisplay.messageId,
      );
      await message.edit(displayPayload);
      return;
    } catch (err) {
      logWithTime(`Could not update existing whitelist display: ${err}`);
    }
  }

  const message = await displayChannel.send(displayPayload);
  await MinecraftWhitelistDisplayMessageModel.findOneAndUpdate(
    { channelId: channel.id },
    { messageId: message.id },
    { upsert: true },
  );
}

async function tryUpdateWhitelistDisplay(
  interaction: ChatInputCommandInteraction,
) {
  try {
    await updateWhitelistDisplay(interaction);
  } catch (err) {
    logWithTime(`Could not refresh whitelist display: ${err}`);
  }
}

async function registerDiscordCommands(client: Client<true>) {
  const commands = [whitelistCommand.toJSON(), unwhitelistCommand.toJSON()];
  const guildId = process.env.DISCORD_GUILD_ID;

  if (guildId) {
    const guild = await client.guilds.fetch(guildId);
    await guild.commands.set(commands);
    logWithTime("✅ Discord guild commands registered");
    return;
  }

  await client.application.commands.set(commands);
  logWithTime("✅ Discord global commands registered");
}

async function handleWhitelistCommand(interaction: ChatInputCommandInteraction) {
  const username = interaction.options.getString("username", true);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const result = await addMinecraftUserToWhitelist(
      username,
      interaction.user.id,
      interaction.user.username,
    );

    switch (result.status) {
      case "added":
        await tryUpdateWhitelistDisplay(interaction);
        await interaction.editReply(
          `Added \`${result.username}\` to the Minecraft whitelist. You have ${result.remainingSlots} whitelist slot${result.remainingSlots === 1 ? "" : "s"} remaining.`,
        );
        return;
      case "already_whitelisted":
        await tryUpdateWhitelistDisplay(interaction);
        await interaction.editReply(
          `\`${result.username}\` is already on the Minecraft whitelist, so this did not use one of your whitelist slots.`,
        );
        return;
      case "limit_reached":
        await interaction.editReply(
          `You already used all ${result.maxWhitelistCount} of your whitelist slots. Remove one with \`/${UNWHITELIST_COMMAND_NAME}\` before adding another username.`,
        );
        return;
    }
  } catch (err) {
    logWithTime(`Error adding ${username} to Minecraft whitelist: ${err}`);
    await interaction.editReply(
      "Could not add that user to the Minecraft whitelist. Please check the username or try again later.",
    );
  }
}

async function handleUnwhitelistCommand(
  interaction: ChatInputCommandInteraction,
) {
  const username = interaction.options.getString("username", true);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const result = await removeMinecraftUserFromWhitelist(
      username,
      interaction.user.id,
    );

    if (result.status === "not_found") {
      await interaction.editReply(
        `\`${result.username}\` is not one of the Minecraft usernames you whitelisted.`,
      );
      return;
    }

    await tryUpdateWhitelistDisplay(interaction);
    await interaction.editReply(
      `Removed \`${result.username}\` from the Minecraft whitelist. You can now whitelist another username.`,
    );
  } catch (err) {
    logWithTime(`Error removing ${username} from Minecraft whitelist: ${err}`);
    await interaction.editReply(
      "Could not remove that user from the Minecraft whitelist. Please try again later.",
    );
  }
}

async function handleUnwhitelistAutocomplete(
  interaction: AutocompleteInteraction,
) {
  const focusedValue = interaction.options.getFocused().toLowerCase();
  const entries = await getWhitelistedUsersForDiscordUser(interaction.user.id);
  const choices = entries
    .map((entry) => entry.minecraftUsername)
    .filter((username) => username.toLowerCase().includes(focusedValue))
    .slice(0, 25)
    .map((username) => ({ name: username, value: username }));

  await interaction.respond(choices);
}

function registerDiscordHandlers(client: Client) {
  client.once(Events.ClientReady, async (readyClient) => {
    logWithTime(`✅ Discord bot logged in as ${readyClient.user.tag}`);

    try {
      await registerDiscordCommands(readyClient);
    } catch (err) {
      logWithTime(`Error registering Discord commands: ${err}`);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isAutocomplete()) {
      if (interaction.commandName === UNWHITELIST_COMMAND_NAME) {
        await handleUnwhitelistAutocomplete(interaction);
      }

      return;
    }

    if (!interaction.isChatInputCommand()) {
      return;
    }

    if (interaction.commandName === WHITELIST_COMMAND_NAME) {
      await handleWhitelistCommand(interaction);
      return;
    }

    if (interaction.commandName === UNWHITELIST_COMMAND_NAME) {
      await handleUnwhitelistCommand(interaction);
    }
  });
}

export async function startDiscordBot() {
  const token = process.env.DISCORD_BOT_TOKEN;

  if (!token) {
    logWithTime("Discord bot disabled; DISCORD_BOT_TOKEN is not set");
    return;
  }

  registerDiscordHandlers(discordbot);
  try {
    await discordbot.login(token);
  } catch (err) {
    logWithTime(`Error starting Discord bot: ${err}`);
  }
}

export default discordbot;
