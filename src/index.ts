import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import {
  context, createServer, getServerPort,
  ScheduledJob, scheduler, TaskRequest, TaskResponse
} from '@devvit/web/server';
import { reddit } from "@devvit/web/server";
import type { OnModMailRequest, TriggerResponse } from "@devvit/web/shared";

const app = new Hono;

app.post("/internal/scheduler/banat", async (c) => {
  const { data } = await c.req.json<TaskRequest<{ usernames: string[], banm?: string, duration?: number }>>(),
    subredditName = context.subredditName, seen = new Set<string>, { duration } = data;
  const result = []; let message = data.banm;
  for (let username of data.usernames) {
    if (seen.has(username)) {
      result.push(`| u/${username} | skipped (duplicate) |`);
      continue;
    } seen.add(username);
    if ((await reddit.getBannedUsers({ subredditName, username }).all()).length) {
      result.push(`| u/${username} | skipped (already banned) |`);
      continue;
    }
    try {
      // @ts-expect-error
      await reddit.banUser({ username, subredditName, message, duration });
      result.push(`| u/${username} | success |`);
    } catch (error) {
      result.push(`| u/${username} | skipped (error) |`);
      console.error(error);
    }
  }
  await reddit.modMail.createModNotification({
    subject: 'Ban Successful', subredditId: (await reddit.getCurrentSubreddit()).id,
    bodyMarkdown: '# a Ban Scheduled for now is successful\n\nSummary:\n\n' +
      '| username | status |\n|:-------|:------|\n' + result.join('\n'),
  });
  return c.json<TaskResponse>({ status: "ok" }, 200);
});

function splitLines(mixed: any): string[] {
  const string = `${mixed}`.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return string.split('\n');
}

function arrayExtend<T>(array: T[], other: T[]): T[] {
  Reflect.apply(Array.prototype.push, array, other);
  return array;
}

app.post("/internal/triggers/on-mod-mail", async (c) => {
  const input = await c.req.json<OnModMailRequest>();

  // Ignore messages from non-moderators (e.g., "participant")
  if (input.messageAuthorType !== "ParticipatingAs_MODERATOR") {
    return c.json<TriggerResponse>({ status: "ok" });
  }

  const { conversation } = await reddit.modMail.getConversation({
    conversationId: input.conversationId,
  });

  const message = conversation?.messages[input.messageId.slice(15)];
  const bodyMarkdown = message?.bodyMarkdown, regexed = /u\/([a-z\-A-Z0-9_]+)/g;
  if (!bodyMarkdown) return c.json<TriggerResponse>({ status: "ok" });
  if (bodyMarkdown.toLowerCase() === '!utcnow') {
    await reddit.modMail.reply({
      conversationId: input.conversationId, isInternal: true, body: fdate(Date.now()),
    });
    return c.json<TriggerResponse>({ status: "ok" });
  }
  const cmd = /^!ban all (?:@"([\x20-\x21\x23-\x7e]+)"|(\d+) ?(d|ms|s)) (?:days=)?(\d+)/.exec(bodyMarkdown);
  if (cmd) {
    let duration = +cmd[4]!;
    // @ts-expect-error
    if (isNaN(cmd[4])) {
      await reddit.modMail.reply({
        conversationId: input.conversationId, isInternal: true,
        body: String(new RangeError(`Duration is NaN`)),
      });
      return c.json<TriggerResponse>({ status: "ok" });
    }

    const usernames = new Array, banMessage = Array();
    for (const line of splitLines(bodyMarkdown)) {
      if (line.startsWith('banmessage:')) banMessage.push(line.replace(/banMessage: */, ''));
      else if (banMessage.length) banMessage.push(line);
      else arrayExtend(usernames, Array.from(line.matchAll(regexed), match => match[1]?.toLowerCase()));
    }

    const count = usernames.length, now = Date.now();
    const runAt = new Date(cmd[1]!), yearlater = now + 31536000_000;
    if (usernames.length > 20) usernames.length = 20;
    // @ts-expect-error
    if (isNaN(runAt)) {
      let time = now;
      switch (cmd[3]) {
        // @ts-expect-error
        case "ms": time += +cmd[2]; break;
        case "s": time += +cmd[2]! * 1_000; break;
        case "d": time += +cmd[4]! * 86400_000; break;
      }
      runAt.setTime(time);
    }
    // @ts-expect-error
    if (isNaN(runAt)) {
      await reddit.modMail.reply({
        conversationId: input.conversationId, body: String(new RangeError(
          `Couldnt Determine Scheduled Date.`)), isInternal: true,
      });
      return c.json<TriggerResponse>({ status: "ok" });
    }

    // @ts-expect-error
    if (runAt < now || runAt > yearlater) {
      await reddit.modMail.reply({
        conversationId: input.conversationId, isInternal: true, body: String(new RangeError(
          `Out Of Range, @"${fdate(runAt)}" must be between @"${fdate(now)}" and @"${fdate(yearlater)}"`)),
      });
      return c.json<TriggerResponse>({ status: "ok" });
    }
    let body = `OK! Scheduling These users to be banned at ${fdate(runAt)} (now='${fdate(now)}')\n\n`;
    body += (count !== usernames.length ? 'trimmed to the first 20 usernames' : '') +
      usernames.map(username => `- u/${username}`).join('\n') + '\n';

    const scheduledJob: ScheduledJob = {
      id: String(Date.now()), name: "banat",
      runAt, data: { usernames, banm: banMessage.join('\n'), duration },
    };

    await scheduler.runJob(scheduledJob);
    await reddit.modMail.reply({
      conversationId: input.conversationId,
      isInternal: true, body,
    });
  }
  return c.json<TriggerResponse>({ status: "ok" });
});

serve({ fetch: app.fetch, createServer, port: getServerPort(), });
function fdate(date: Date | string | number) {
  return new Date(date).toUTCString();
}
