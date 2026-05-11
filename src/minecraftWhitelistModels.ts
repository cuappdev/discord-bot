import { getModelForClass, index, prop } from "@typegoose/typegoose";

@index({ discordUserId: 1, minecraftUuid: 1 }, { unique: true })
@index({ minecraftUuid: 1 }, { unique: true })
class MinecraftWhitelistEntry {
  @prop({ required: true })
  discordUserId!: string;

  @prop({ required: true })
  discordUsername!: string;

  @prop({ required: true })
  minecraftUuid!: string;

  @prop({ required: true })
  minecraftUsername!: string;

  @prop({ required: true })
  createdAt!: Date;
}

class MinecraftWhitelistDisplayMessage {
  @prop({ required: true, unique: true })
  channelId!: string;

  @prop({ required: true })
  messageId!: string;
}

const MinecraftWhitelistEntryModel = getModelForClass(MinecraftWhitelistEntry);
const MinecraftWhitelistDisplayMessageModel = getModelForClass(
  MinecraftWhitelistDisplayMessage,
);

export {
  MinecraftWhitelistDisplayMessage,
  MinecraftWhitelistDisplayMessageModel,
  MinecraftWhitelistEntry,
  MinecraftWhitelistEntryModel,
};
