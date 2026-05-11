import WebSocket from "ws";
import { parseMinecraftWhitelistOutput } from "./minecraftWhitelistParser";
import {
  PterodactylWebsocketDetails,
  PterodactylWebsocketMessage,
} from "./minecraftWhitelistTypes";

function getPterodactylConfig() {
  const baseUrl = process.env.PTERODACTYL_URL;
  const serverId = process.env.PTERODACTYL_SERVER_ID;
  const apiKey = process.env.PTERODACTYL_API_KEY;

  if (!baseUrl || !serverId || !apiKey) {
    throw new Error(
      "Missing Pterodactyl configuration. Set PTERODACTYL_URL, PTERODACTYL_SERVER_ID, and PTERODACTYL_API_KEY.",
    );
  }

  return {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ""),
    serverId,
  };
}

function getPterodactylOrigin() {
  const { baseUrl } = getPterodactylConfig();
  return new URL(baseUrl).origin;
}

export async function sendPterodactylCommand(command: string) {
  const { apiKey, baseUrl, serverId } = getPterodactylConfig();
  const response = await fetch(
    `${baseUrl}/api/client/servers/${serverId}/command`,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ command }),
    },
  );

  if (!response.ok) {
    const responseBody = await response.text();
    throw new Error(
      `Pterodactyl returned ${response.status} ${response.statusText}${
        responseBody ? `: ${responseBody}` : ""
      }`,
    );
  }
}

async function getPterodactylWebsocketDetails() {
  const { apiKey, baseUrl, serverId } = getPterodactylConfig();
  const response = await fetch(
    `${baseUrl}/api/client/servers/${serverId}/websocket`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    },
  );

  if (!response.ok) {
    const responseBody = await response.text();
    throw new Error(
      `Pterodactyl returned ${response.status} ${response.statusText}${
        responseBody ? `: ${responseBody}` : ""
      }`,
    );
  }

  return (await response.json()) as PterodactylWebsocketDetails;
}

export async function getMinecraftWhitelistFromServer() {
  const websocketDetails = await getPterodactylWebsocketDetails();

  return new Promise<string[]>((resolve, reject) => {
    const socket = new WebSocket(websocketDetails.data.socket, {
      handshakeTimeout: 10000,
      origin: getPterodactylOrigin(),
    });
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      socket.close();
      reject(new Error("Timed out waiting for Minecraft whitelist output."));
    }, 10000);

    const finish = (whitelist: string[]) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      socket.close();
      resolve(whitelist);
    };

    const fail = (err: Error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      socket.close();
      reject(err);
    };

    socket.on("open", () => {
      socket.send(
        JSON.stringify({
          event: "auth",
          args: [websocketDetails.data.token],
        }),
      );
    });

    socket.on("error", (err) => {
      fail(
        new Error(`Error connecting to Pterodactyl websocket: ${err.message}`),
      );
    });

    socket.on("unexpected-response", (_request, response) => {
      fail(
        new Error(
          `Pterodactyl websocket rejected connection with ${response.statusCode} ${response.statusMessage}`,
        ),
      );
    });

    socket.on("message", (eventData) => {
      const data =
        typeof eventData === "string" ? eventData : eventData.toString("utf8");

      if (!data) {
        return;
      }

      let message: PterodactylWebsocketMessage;

      try {
        message = JSON.parse(data) as PterodactylWebsocketMessage;
      } catch (err) {
        fail(new Error(`Could not parse Pterodactyl websocket message: ${err}`));
        return;
      }

      if (message.event === "auth success") {
        socket.send(
          JSON.stringify({
            event: "send command",
            args: ["whitelist list"],
          }),
        );
        return;
      }

      if (message.event !== "console output") {
        return;
      }

      const output = message.args?.[0];

      if (!output) {
        return;
      }

      const whitelist = parseMinecraftWhitelistOutput(output);

      if (whitelist) {
        finish(whitelist);
      }
    });
  });
}
