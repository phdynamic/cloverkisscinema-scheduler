const prisma = require('./db');
const { getAgent, clearAgent } = require('./atproto');
const { BASE_URL, CKC_HANDLE, NOTIFY_GROUP_NAME } = require('./config');

// Direct messages go through Bluesky's chat service, reached via the account's own PDS.
const CHAT_DID = 'did:web:api.bsky.chat';

async function sendDm(recipientDid, text, embed) {
  const agent = (await getAgent()).withProxy('bsky_chat', CHAT_DID);
  const chat = agent.api.chat.bsky.convo;
  const { data } = await chat.getConvoForMembers({ members: [recipientDid] });
  await chat.sendMessage({ convoId: data.convo.id, message: embed ? { text, embed } : { text } });
}

// The group chat is found by name in the account's conversation list (group chats are
// ordinary convos with kind = groupConvo and a name). The id is cached once found.
let groupConvoId = null;

async function findGroupConvoId(chat) {
  if (groupConvoId) return groupConvoId;
  let cursor;
  do {
    const { data } = await chat.listConvos({ limit: 100, cursor });
    const match = data.convos.find((c) => c.kind?.$type === 'chat.bsky.convo.defs#groupConvo' && c.kind.name === NOTIFY_GROUP_NAME);
    if (match) return (groupConvoId = match.id);
    cursor = data.cursor;
  } while (cursor);
  throw new Error(`no group chat named "${NOTIFY_GROUP_NAME}" in @${CKC_HANDLE}'s conversations (is the account a member?)`);
}

async function sendToGroup(text, embed) {
  const chat = (await getAgent()).withProxy('bsky_chat', CHAT_DID).api.chat.bsky.convo;
  try {
    await chat.sendMessage({ convoId: await findGroupConvoId(chat), message: embed ? { text, embed } : { text } });
  } catch (err) {
    groupConvoId = null; // the group may have been recreated or renamed: look it up again next time
    throw err;
  }
}

// Post the message in the contributors group chat. Best effort, like the manager DMs.
async function dmGroup(text, embed) {
  try {
    try {
      await sendToGroup(text, embed);
    } catch (err) {
      clearAgent();
      await sendToGroup(text, embed); // one retry with a fresh login and lookup
    }
  } catch (err) {
    console.error(`Could not post to the "${NOTIFY_GROUP_NAME}" group chat:`, err.message);
  }
}

// DM every manager from the Clover Kiss account. Best effort: a failed DM is logged and
// never blocks the save or the send. Needs an app password with DM access.
async function dmManagers(text, embed) {
  try {
    const admins = await prisma.user.findMany({ where: { role: 'admin' }, select: { did: true } });
    for (const { did } of admins) {
      if (did.startsWith('did:dev:')) continue; // local dev bypass user
      try {
        await sendDm(did, text, embed);
      } catch (err) {
        clearAgent();
        await sendDm(did, text, embed); // one retry with a fresh login
      }
    }
  } catch (err) {
    console.error(`Could not DM the manager from @${CKC_HANDLE}:`, err.message);
  }
}

// A post is waiting for approval.
async function notifyPendingPost(post) {
  const who = post.submittedByHandle ? `@${post.submittedByHandle}` : 'Someone';
  const preview = post.threads?.[0]?.text || '(image only)';
  await dmManagers(`${who} submitted a post for approval:\n\n“${preview}”\n\n${BASE_URL}/?tab=pending`);
}

// A post has gone out: tell the contributors group. `ref` is { uri, cid } of the live post; it is embedded so the DM
// shows the post as it appears on Bluesky (images included), with a link as a fallback.
async function notifyPostSent(post, ref) {
  const who = post.submittedByHandle ? ` (by @${post.submittedByHandle})` : '';
  const link = ref ? `\nhttps://bsky.app/profile/${CKC_HANDLE}/post/${ref.uri.split('/').pop()}` : '';
  const embed = ref ? { $type: 'app.bsky.embed.record', record: { uri: ref.uri, cid: ref.cid } } : undefined;
  await dmGroup(`Posted to @${CKC_HANDLE}${who}:${link}`, embed);
}

module.exports = { notifyPendingPost, notifyPostSent };
