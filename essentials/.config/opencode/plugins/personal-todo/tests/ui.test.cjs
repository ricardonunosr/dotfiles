const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const model = require("../model");

function signal() {
  let version = 0;
  const callbacks = [];
  return {
    Connect: (callback) => { callbacks.push(callback); },
    Fire: (...args) => { version++; for (const callback of callbacks) callback(...args); },
    Version: () => version,
  };
}

function sharedStore(value = model.emptyState()) {
  let state = structuredClone(value);
  let writes = 0;
  const changed = signal();
  return {
    Get: () => structuredClone(state),
    Set: (next) => { state = structuredClone(next); writes++; changed.Fire(next); },
    Version: changed.Version, Changed: changed, writes: () => writes,
  };
}

function load(store = sharedStore(), session = true) {
  const contributions = { panels: [], dialogs: [], slots: [], commands: [] };
  const editors = [];
  const opened = [];
  const errors = [];
  const ui = {};
  for (const type of ["row", "col", "checkbox", "iconButton", "spacer", "field", "button", "segmented", "virtualList"]) {
    ui[type] = (props, children = []) => ({ type, props, children });
  }
  for (const type of ["text", "rich", "icon"]) {
    ui[type] = (content, props = {}) => ({ type, content, props, children: [] });
  }
  ui.divider = () => ({ type: "divider", props: {}, children: [] });
  const services = {
    Store: { Value: (name) => { assert.equal(name, "tasks"); return store; } },
    Layout: { OpenPanel: (id) => opened.push(["panel", id]) },
    Sessions: { Routed: () => session ? { id: "session" } : null },
    Dialog: { Open: (id) => opened.push(["dialog", id]) },
    Toast: { Error: (...args) => errors.push(args) },
    Theme: { Changed: signal() },
  };
  const ctx = {
    GetService: (name) => {
      assert.ok(name in services, `Unexpected privileged service: ${name}`);
      return services[name];
    },
    CreateSignal: signal,
    CreateEditor: (initial) => {
      let text = initial;
      const changed = signal();
      const editor = {
        Text: () => text,
        SetText: (next) => { text = next; changed.Fire(text); },
        Focus: () => {}, Version: changed.Version, Changed: changed,
      };
      editors.push(editor);
      return editor;
    },
    AddCommand: (value) => contributions.commands.push(value),
    AddPanel: (value) => contributions.panels.push(value),
    AddDialog: (value) => contributions.dialogs.push(value),
    AddSlot: (value) => contributions.slots.push(value),
  };
  const sandbox = {
    module: { exports: {} },
    require: (id) => {
      if (id === "@opencode/plugin") return { defineWindow: (setup) => setup(ctx) };
      if (id === "@opencode/ui") return ui;
      if (id === "./model") return model;
      throw new Error(`Unexpected dependency: ${id}`);
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../init.js"), "utf8"), sandbox);
  const view = { dark: false, Handler: (fn) => fn, Memo: (_key, _version, build) => build() };
  const render = () => contributions.panels[0].render(view);
  const sidebar = () => contributions.slots[0].render(view);
  return { store, contributions, editors, opened, errors, render, sidebar };
}

function flatten(node) {
  if (!node) return [];
  const children = [...node.children];
  if (node.type === "virtualList") {
    for (let i = 0; i < node.props.count; i++) children.push(node.props.renderRow(i));
  }
  return [node, ...children.flatMap(flatten)];
}

function find(app, predicate) {
  const result = flatten(app.render()).find(predicate);
  assert.ok(result, "Expected UI control to exist");
  return result;
}

function button(app, text) {
  return find(app, (node) => node.type === "button" && node.props.text === text);
}

function add(app, title) {
  app.editors[0].SetText(title);
  button(app, "Add").props.onPress({});
}

test("registers a sidebar button, panel, home dialog, and /todos command without writing", () => {
  const app = load();
  assert.equal(app.contributions.slots[0].at, "sidebar.header");
  assert.equal(app.contributions.commands[0].slash.name, "todos");
  flatten(app.sidebar()).find((n) => n.props.key === "personal-todo-open").props.onPress({});
  assert.deepEqual(app.opened, [["panel", "list"]]);
  assert.equal(app.store.writes(), 0);
  const home = load(sharedStore(), false);
  home.contributions.commands[0].run();
  assert.deepEqual(home.opened, [["dialog", "list"]]);
});

test("sidebar action matches the native navigation row geometry and typography", () => {
  const app = load();
  const nodes = flatten(app.sidebar());
  const row = nodes.find((n) => n.props.key === "personal-todo-open");
  assert.equal(row.type, "row");
  assert.equal(row.props.role, "button");
  assert.equal(row.props.focusable, true);
  assert.equal(row.props.h, 28);
  assert.equal(row.props.px, 8);
  assert.equal(row.props.gap, 8);
  assert.equal(row.props.align, "center");
  assert.equal(row.props.radius, 6);
  assert.equal(row.props.hoverGroup, true);
  assert.equal(nodes.find((n) => n.props.key === "todo-sidebar-icon").props.size, 16);
  const label = nodes.find((n) => n.props.key === "todo-sidebar-label");
  assert.equal(label.content, "To-do (0)");
  assert.equal(label.props.size, 13);
  assert.equal(label.props.weight, 440);
  assert.equal(label.props.lineHeight, 16);
  assert.equal(label.props.tracking, 0);
  assert.equal(label.props.color, "text-faint");
  assert.equal(label.props.hoverGroupColor, "text-chrome");
});

test("add, edit, complete, filter, delete and undo work through UI handlers", () => {
  const app = load();
  add(app, "First");
  assert.equal(app.store.Get().items[0].title, "First");
  assert.equal(app.editors[0].Text(), "");
  find(app, (n) => n.type === "iconButton" && n.props.icon === "edit").props.onPress({});
  app.editors[1].SetText("Renamed");
  button(app, "Save").props.onPress({});
  find(app, (n) => n.type === "checkbox").props.onChange({ checked: true });
  assert.equal(app.store.Get().items[0].title, "Renamed");
  assert.equal(app.store.Get().items[0].completed, true);
  find(app, (n) => n.type === "segmented").props.onChange({ value: "open" });
  assert.equal(flatten(app.render()).filter((n) => n.type === "checkbox").length, 0);
  find(app, (n) => n.type === "segmented").props.onChange({ value: "done" });
  find(app, (n) => n.type === "iconButton" && n.props.icon === "trash").props.onPress({});
  assert.equal(app.store.Get().items.length, 0);
  button(app, "Undo").props.onPress({});
  assert.equal(app.store.Get().items.length, 1);
  assert.equal(app.store.Get().items[0].completed, true);
  assert.equal(app.errors.length, 0);
});

test("Enter submits and canceling an edit preserves the new-task draft", () => {
  const app = load();
  app.editors[0].SetText("Enter task");
  find(app, (n) => n.type === "field").props.onSubmit({});
  app.editors[0].SetText("Unfinished draft");
  find(app, (n) => n.type === "iconButton" && n.props.icon === "edit").props.onPress({});
  app.editors[1].SetText("Unsaved edit");
  button(app, "Cancel").props.onPress({});
  assert.equal(app.editors[0].Text(), "Unfinished draft");
  assert.equal(app.store.Get().items[0].title, "Enter task");
});

test("different windows and plugin reloads share the global list and pending count", () => {
  const store = sharedStore();
  const first = load(store);
  const second = load(store);
  add(first, "Global task");
  assert.equal(flatten(second.sidebar()).find((n) => n.props.key === "todo-sidebar-label").content, "To-do (1)");
  find(second, (n) => n.type === "checkbox").props.onChange({ checked: true });
  assert.equal(flatten(first.sidebar()).find((n) => n.props.key === "todo-sidebar-label").content, "To-do (0)");
  const reloaded = load(store);
  assert.equal(find(reloaded, (n) => n.type === "checkbox").props.checked, true);
});

test("invalid storage is displayed read-only without silently dropping data", () => {
  const store = sharedStore({ schemaVersion: 99, items: [] });
  const app = load(store);
  assert.ok(find(app, (n) => n.props.role === "alert"));
  assert.equal(button(app, "Add").props.disabled, true);
  add(app, "Do not overwrite");
  assert.equal(store.writes(), 0);
  assert.equal(app.errors.length, 1);
  assert.equal(store.Get().schemaVersion, 99);
});

test("invalid titles show errors and preserve the draft", () => {
  const app = load();
  const long = "x".repeat(501);
  add(app, long);
  assert.equal(app.errors.length, 1);
  assert.equal(app.editors[0].Text(), long);
  assert.equal(app.store.writes(), 0);
});

test("task text is passed to native rich text as a literal string", () => {
  const app = load();
  const text = "<script>no execution</script> **not markdown**";
  add(app, text);
  const row = find(app, (n) => n.type === "rich");
  assert.equal(row.content[0].text, text);
});

test("reorder controls disable boundaries and move tasks through UI handlers", () => {
  const app = load();
  add(app, "One");
  add(app, "Two");
  const [one, two] = app.store.Get().items;
  assert.equal(find(app, (n) => n.props.key === `move-up-${one.id}`).props.icon, "personal-todo:move-up");
  assert.equal(find(app, (n) => n.props.key === `move-down-${two.id}`).props.icon, "personal-todo:move-down");
  assert.equal(find(app, (n) => n.props.key === `move-up-${one.id}`).props.disabled, true);
  assert.equal(find(app, (n) => n.props.key === `move-down-${two.id}`).props.disabled, true);
  find(app, (n) => n.props.key === `move-up-${two.id}`).props.onPress({});
  assert.deepEqual(app.store.Get().items.map((item) => item.title), ["Two", "One"]);
  assert.equal(find(app, (n) => n.props.key === `move-up-${two.id}`).props.disabled, true);
  find(app, (n) => n.props.key === `move-down-${two.id}`).props.onPress({});
  assert.deepEqual(app.store.Get().items.map((item) => item.title), ["One", "Two"]);
  assert.equal(app.errors.length, 0);
});

test("reorder controls respect the visible filter and synchronize across windows", () => {
  const store = sharedStore();
  const app = load(store);
  const other = load(store);
  add(app, "Open one");
  add(app, "Done");
  add(app, "Open two");
  const [one, done, two] = store.Get().items;
  find(app, (n) => n.props.key === `complete-${done.id}`).props.onChange({ checked: true });
  find(app, (n) => n.type === "segmented").props.onChange({ value: "open" });
  assert.equal(find(app, (n) => n.props.key === `move-up-${one.id}`).props.disabled, true);
  find(app, (n) => n.props.key === `move-up-${two.id}`).props.onPress({});
  assert.deepEqual(store.Get().items.map((item) => item.title), ["Open two", "Done", "Open one"]);
  assert.deepEqual(flatten(other.render()).filter((n) => n.type === "rich").map((n) => n.content[0].text),
    ["Open two", "Done", "Open one"]);
});
