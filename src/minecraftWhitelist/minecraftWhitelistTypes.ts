export type MinecraftProfile = {
  id: string;
  name: string;
};

export type WhitelistResult =
  | {
      status: "added";
      username: string;
      remainingSlots: number;
    }
  | {
      status: "already_whitelisted";
      username: string;
      whitelistedByDiscordUserId?: string;
    }
  | {
      status: "limit_reached";
      maxWhitelistCount: number;
    };

export type RemoveWhitelistResult =
  | {
      status: "removed";
      username: string;
    }
  | {
      status: "not_found";
      username: string;
    };

export type PterodactylWebsocketDetails = {
  data: {
    token: string;
    socket: string;
  };
};

export type PterodactylWebsocketMessage = {
  event?: string;
  args?: string[];
};

export type MinecraftWhitelistDisplayEntry = {
  minecraftUsername: string;
  whitelistedByDiscordUserId?: string;
};

export type MinecraftWhitelistDisplay = {
  entries: MinecraftWhitelistDisplayEntry[];
  errorMessage?: string;
  source: "server" | "tracked";
};

export type MongoError = {
  code?: number;
};
