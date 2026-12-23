// OpenCode Desktop GUI plugin. No server, network, or workspace capabilities.
const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const { createTodoStore, emptyState } = require("./model");

module.exports = plugin.defineWindow((ctx) => {
  const Store = ctx.GetService("Store");
  const Layout = ctx.GetService("Layout");
  const Sessions = ctx.GetService("Sessions");
  const Dialog = ctx.GetService("Dialog");
  const Toast = ctx.GetService("Toast");
  const Theme = ctx.GetService("Theme");
  const tasks = Store.Value("tasks", emptyState());
  const todos = createTodoStore(tasks);
  const changed = ctx.CreateSignal();
  const newTask = ctx.CreateEditor("");
  const editTask = ctx.CreateEditor("");
  /** @type {"all" | "open" | "done"} */
  let filter = "all";
  /** @type {{id: string, originalTitle: string} | null} */
  let editing = null;
  /** @type {import("./model").RemovedTodo | null} */
  let removed = null;

  tasks.Changed.Connect(() => changed.Fire());
  newTask.Changed.Connect(() => changed.Fire());
  editTask.Changed.Connect(() => changed.Fire());
  Theme.Changed.Connect(() => changed.Fire());

  /** @param {unknown} error */
  function showError(error) {
    Toast.Error("Personal To-do", error instanceof Error ? error.message : String(error));
  }

  /** @param {() => void} action */
  function perform(action) {
    try { action(); } catch (error) { showError(error); }
  }

  function submit() {
    perform(() => {
      if (editing) {
        todos.rename(editing.id, editTask.Text(), editing.originalTitle);
        editing = null;
        editTask.SetText("");
      } else {
        todos.add(newTask.Text());
        newTask.SetText("");
      }
      changed.Fire();
    });
  }

  function open() {
    if (Sessions.Routed()) Layout.OpenPanel("list");
    else Dialog.Open("list");
  }

  /** @param {View} view @param {import("./model").Todo} item @param {number} index @param {number} count */
  function renderTask(view, item, index, count) {
    return ui.row({ key: item.id, w: "full", align: "start", gap: 8, px: 4, py: 8 }, [
      ui.checkbox({
        key: `complete-${item.id}`,
        text: "",
        label: `${item.completed ? "Reopen" : "Complete"}: ${item.title}`,
        checked: item.completed,
        onChange: view.Handler((event) => perform(() => {
          todos.setCompleted(item.id, event.checked === true);
        })),
      }),
      ui.col({ grow: 1, minW: 0, pt: 2 }, [
        ui.rich([{ text: item.title, strike: item.completed }], {
          wrap: true, color: item.completed ? "text-weak" : "text-base", size: 13,
        }),
      ]),
      ui.iconButton({
        key: `move-up-${item.id}`, icon: "personal-todo:move-up", size: "small",
        label: `Move up: ${item.title}`, help: "Move up in this view", disabled: index === 0,
        onPress: view.Handler(() => perform(() => { todos.move(item.id, -1, filter); })),
      }),
      ui.iconButton({
        key: `move-down-${item.id}`, icon: "personal-todo:move-down", size: "small",
        label: `Move down: ${item.title}`, help: "Move down in this view", disabled: index === count - 1,
        onPress: view.Handler(() => perform(() => { todos.move(item.id, 1, filter); })),
      }),
      ui.iconButton({
        key: `edit-${item.id}`, icon: "edit", size: "small", label: `Edit: ${item.title}`,
        help: "Edit task",
        onPress: view.Handler(() => {
          // Read the latest text, rather than a potentially old rendered row.
          perform(() => {
            const current = todos.get().items.find((task) => task.id === item.id);
            if (!current) return;
            editing = { id: current.id, originalTitle: current.title };
            editTask.SetText(current.title);
            changed.Fire();
            editTask.Focus();
          });
        }),
      }),
      ui.iconButton({
        key: `delete-${item.id}`, icon: "trash", size: "small", label: `Delete: ${item.title}`,
        help: "Delete task (can be undone)",
        onPress: view.Handler(() => perform(() => {
          const deletion = todos.remove(item.id);
          if (deletion) removed = deletion;
          if (editing && editing.id === item.id) editing = null;
          changed.Fire();
        })),
      }),
    ]);
  }

  /** @param {View} view */
  function renderList(view) {
    const version = `${tasks.Version()}:${changed.Version()}:${newTask.Version()}:${editTask.Version()}:${view.dark}`;
    return view.Memo("personal-todo-list", version, () => {
      /** @type {import("./model").Todo[]} */
      let items = [];
      let error = "";
      try { items = todos.get().items; } catch (reason) {
        error = reason instanceof Error ? reason.message : String(reason);
      }
      const pending = items.filter((item) => !item.completed).length;
      const visible = items.filter((item) => filter === "all"
        || (filter === "done" ? item.completed : !item.completed));
      const editor = editing ? editTask : newTask;
      return ui.col({ w: "full", h: "full", minH: 0, pad: 16, gap: 12, fill: "bg-base" }, [
        ui.row({ w: "full", align: "center", gap: 8 }, [
          ui.icon("checklist", { size: 20, color: "icon-strong" }),
          ui.text("Personal To-do", { size: 17, weight: "semibold", color: "text-strong" }),
          ui.spacer({ grow: 1 }),
          ui.text(`${pending} open`, { size: 12, color: "text-weak" }),
        ]),
        ui.text("One private list across all projects and sessions.", { size: 12, color: "text-weak", wrap: true }),
        error ? ui.text(error, { color: "status-danger", wrap: true, role: "alert" }) : null,
        editing ? ui.text("Editing task", { size: 12, color: "text-interactive" }) : null,
        ui.row({ w: "full", gap: 8, align: "center" }, [
          ui.field({
            key: editing ? "todo-edit-input" : "todo-new-input",
            editor, grow: 1, minW: 0,
            label: editing ? "Edit task" : "New task",
            placeholder: "What needs doing?", disabled: !!error,
            onSubmit: view.Handler(submit),
          }),
          ui.button({
            key: "todo-submit", text: editing ? "Save" : "Add", variant: "primary", size: "small",
            disabled: !!error || !editor.Text().trim(), onPress: view.Handler(submit),
          }),
          editing ? ui.button({
            key: "todo-cancel", text: "Cancel", variant: "ghost", size: "small",
            onPress: view.Handler(() => { editing = null; changed.Fire(); }),
          }) : null,
        ]),
        ui.segmented({
          key: "todo-filter", value: filter,
          items: [{ id: "all", label: "All" }, { id: "open", label: "Open" }, { id: "done", label: "Done" }],
          onChange: view.Handler((event) => {
            if (event.value === "all" || event.value === "open" || event.value === "done") {
              filter = event.value;
              changed.Fire();
            }
          }),
        }),
        ui.divider(),
        visible.length ? ui.virtualList({
          key: "todo-items", count: visible.length, estimatedRowHeight: 48,
          version, grow: 1, minH: 0, w: "full",
          rowKey: (index) => visible[index].id,
          renderRow: (index) => renderTask(view, visible[index], index, visible.length),
        }) : ui.col({ grow: 1, minH: 120, gap: 8, center: true }, [
          ui.icon("circle-check", { size: 28, color: "icon-weak" }),
          ui.text(error ? "Task data unavailable" : items.length === 0 ? "Your list is empty" : "No matching tasks", {
            color: "text-weak", size: 14,
          }),
          ui.text(items.length === 0 && !error ? "Add your first task above." : "", { size: 12, color: "text-weaker" }),
        ]),
        removed ? ui.row({ w: "full", gap: 8, align: "center", pad: 8, radius: 6, fill: "surface-1" }, [
          ui.text(`Deleted: ${removed.item.title}`, { grow: 1, minW: 0, truncate: true, size: 12, color: "text-weak" }),
          ui.button({
            key: "todo-undo", text: "Undo", size: "small", variant: "ghost", disabled: !!error,
            onPress: view.Handler(() => perform(() => {
              if (removed) todos.restore(removed);
              removed = null;
              changed.Fire();
            })),
          }),
        ]) : null,
        ui.text("Saved automatically on this device · not shared with the agent", { size: 11, color: "text-weaker", wrap: true }),
      ]);
    });
  }

  ctx.AddCommand({ id: "open", title: "Personal To-do: Open list", slash: { name: "todos" }, run: open });
  ctx.AddPanel({
    id: "list", title: "Personal To-do", icon: "checklist", width: 420,
    description: "Your global personal checklist", render: renderList,
  });
  // Home/draft screens have no session panel, so the same global list opens as a dialog.
  ctx.AddDialog({ id: "list", title: "Personal To-do", size: "large", render: renderList });
  ctx.AddSlot({
    id: "sidebar-button", at: "sidebar.header", order: 50,
    render: (view) => {
      const version = `${tasks.Version()}:${changed.Version()}:${view.dark}`;
      return view.Memo("personal-todo-sidebar", version, () => {
        let count = "";
        try { count = ` (${todos.get().items.filter((item) => !item.completed).length})`; }
        catch (_) { count = " (!)"; }
        // Match the native sidebar action rows (New session/Home), rather than
        // ui.button's centered, heavier label and additional outer padding.
        return ui.col({ w: "full" }, [ui.row({
          key: "personal-todo-open", w: "full", h: 28, px: 8, gap: 8,
          align: "center", radius: 6, focusable: true, role: "button", hoverGroup: true,
          hover: "surface-hover", press: "surface-press",
          label: "Open personal to-do list", help: "Your personal checklist, shared across sessions",
          onPress: view.Handler(open),
        }, [
          ui.icon("checklist", { key: "todo-sidebar-icon", size: 16, color: "text-faint", hoverGroupColor: "text-chrome" }),
          ui.text(`To-do${count}`, {
            key: "todo-sidebar-label", size: 13, weight: 440, lineHeight: 16, tracking: 0,
            color: "text-faint", hoverGroupColor: "text-chrome", grow: 1, minW: 0, truncate: true,
          }),
        ])]);
      });
    },
  });
});
