// Audit des tâches du coach 2026-12-25, n° 25 : le petit panneau de messages marquait « lus » les messages des autres
// clients.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const rx = require('rxjs');
const operators = require('rxjs/operators');

/** The browser tab: in front (visible) or left in the background (hidden). */
const page = { visibilityState: 'visible' };

/** A file of the site without Angular: decorators do nothing, imports are empty stand-ins unless given in `modules`. */
function load(file, modules = {}) {
  const exports = {};
  const stand = new Proxy({}, { get: () => () => () => undefined });
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText, {
    exports, console, document: page, localStorage: storage, sessionStorage: storage, setTimeout, clearTimeout,
    require: (name) => modules[name] || stand,
  });
  return exports;
}

const rxModules = { rxjs: rx, 'rxjs/operators': operators };
const notificationModel = load('src/app/models/notification.ts');
const { ChatService } = load('src/app/service/chat.service.ts', rxModules);
const { HeaderComponent } = load('src/app/template/layout/header/header.component.ts',
  { ...rxModules, '../../../models/notification': notificationModel });
const { ChatComponent } = load('src/app/components/chat/chat/chat.component.ts', rxModules);

function chatService() {
  return new ChatService({ messages$: rx.of(null) }, {}, {}, {});
}

/** The header with the message notifications it knows; records what it marks read. */
function header(chat, notifications) {
  const h = Object.create(HeaderComponent.prototype);
  const marked = [];
  Object.assign(h, {
    chatService: chat,
    chatPanelOpen: true,
    notifications,
    notificationsMessages: [],
    unreadConversations: 0,
    userId: 'coach-1',
    destroy$: new rx.Subject(),
    cdRef: { detectChanges: () => {} },
    webSocketService: { markNotificationsAsSeen: (ids) => marked.push(...ids) },
    notificationService: {
      getMessagesNotifs: () => rx.of(notifications.map((n) => ({ ...n }))),
      markNotificationsAsSeen: (ids) => { marked.push(...ids); return rx.of(null); },
    },
  });
  return { h, marked };
}

const message = (id, conversationId) => ({
  id, entityId: conversationId, notificationType: 'PUSH_NOTIF_MESSAGE', seen: false, createdAt: new Date(),
});

test('le panneau ouvert sur la conversation de Julie ne marque pas lu le message de Karim', () => {
  page.visibilityState = 'visible';
  const chat = chatService();
  chat.notifyConversationOpened('conv-julie');
  const karim = message('n-karim', 'conv-karim');
  const julie = message('n-julie', 'conv-julie');
  const { h, marked } = header(chat, [karim, julie]);

  assert.equal(h.readIfShown(karim), false);
  assert.equal(karim.seen, false);
  assert.equal(h.readIfShown(julie), true);
  assert.equal(julie.seen, true);
  assert.deepEqual(marked, ['n-julie']);
});

test('panneau ouvert sur la liste (aucune conversation affichée) : aucun message n\'est marqué lu', () => {
  page.visibilityState = 'visible';
  const chat = chatService();
  const karim = message('n-karim', 'conv-karim');
  const { h, marked } = header(chat, [karim]);

  assert.equal(h.readIfShown(karim), false);
  assert.deepEqual(marked, []);
});

test('onglet laissé en arrière-plan : la conversation ouverte n\'est pas marquée lue', () => {
  const chat = chatService();
  chat.notifyConversationOpened('conv-julie');
  const julie = message('n-julie', 'conv-julie');
  const { h, marked } = header(chat, [julie]);

  page.visibilityState = 'hidden';
  assert.equal(chat.isConversationShown('conv-julie'), false);
  assert.equal(h.readIfShown(julie), false);
  h.getMessagesNotifs(); // the 5-second check
  assert.deepEqual(marked, []);

  page.visibilityState = 'visible';
  h.getMessagesNotifs();
  assert.deepEqual(marked, ['n-julie']);
});

test('retour à la liste dans le panneau : la conversation cachée n\'est plus lue, ses messages restent non lus', () => {
  page.visibilityState = 'visible';
  const chat = chatService();
  const c = Object.create(ChatComponent.prototype);
  Object.assign(c, { chatService: chat, embeddedMode: false, panelMode: true, isMobile: true, showList: false,
    selectedConv: { id: 'conv-julie' } });
  chat.notifyConversationOpened('conv-julie');

  c.backToList();

  assert.equal(c.showList, true);
  assert.equal(chat.getActiveConversationId(), null);
  const julie = message('n-julie', 'conv-julie');
  const { h, marked } = header(chat, [julie]);
  assert.equal(h.readIfShown(julie), false);
  h.getMessagesNotifs();
  assert.deepEqual(marked, []);
});

test('grande page Messages sur ordinateur : la liste reste à côté, la conversation reste lue', () => {
  const chat = chatService();
  const c = Object.create(ChatComponent.prototype);
  Object.assign(c, { chatService: chat, embeddedMode: false, panelMode: false, isMobile: false, showList: false,
    selectedConv: { id: 'conv-julie' } });
  chat.notifyConversationOpened('conv-julie');

  c.backToList();

  assert.equal(chat.getActiveConversationId(), 'conv-julie');
});
