"use strict";
/* gamatutor — Accounts, cloud projects (save, open, version history) and usage events.
   Uses api.js. Everything here is optional: signed out, the editor only uses the browser.
   The js/ files share one global scope and load in order (see index.html). */

/* ---- which server project the open project is ----
   The browser keeps one project (localStorage, see state.js). If it was opened from or
   saved to the server, this link says which server project and version it is. */
const CLOUD_KEY = "gamatutor.cloud.v1"; // { userId, projectId, versionNo, dirty }
const cloud = { link: readStore(CLOUD_KEY), saving: false, changes: 0 };

/** The link, if the open project belongs to the signed-in user. */
function cloudLink() {
  const l = cloud.link;
  return account && l && l.userId === account.user.id ? l : null;
}
function setCloudLink(link) {
  cloud.link = link;
  writeStore(CLOUD_KEY, link);
  renderCloud();
}
function cloudUnlink() {
  if (cloud.link) setCloudLink(null);
}
/** Called by markDirty() on every edit. */
function cloudNoteChange() {
  cloud.changes++;
  const l = cloudLink();
  if (l && !l.dirty) setCloudLink({ ...l, dirty: true });
}

/* ---- usage events (server/README.md lists the types) ---- */
function track(type, details = null) {
  if (!account) return;
  const l = cloudLink();
  const event = { type, projectId: l ? l.projectId : null };
  if (details) event.details = details;
  api("POST", "/events", event).catch(() => {}); // never let analytics get in the way
}

/* ---- account ---- */
function onSessionExpired() {
  clearSession();
  renderCloud();
  toast("You were signed out. Sign in again to use the cloud.", "user");
}

async function signOut() {
  try { await api("POST", "/auth/logout"); } catch {}
  clearSession();
  renderCloud();
  toast("Signed out", "logOut");
}

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

function dialogHead(title) {
  return `<div class="dlg-head"><h3>${title}</h3><button type="button" class="icon-btn" data-close aria-label="Close">${icon("x")}</button></div>`;
}
/** Opens #cloudDialog with this HTML. [data-close] buttons close it. */
function showCloudDialog(html) {
  const d = $("cloudDialog");
  if (!d.open) d.onclose = null; // a new dialog: forget the previous one's close handler
  d.innerHTML = html;
  d.onclick = (e) => { if (e.target.closest("[data-close]")) d.close(); };
  if (!d.open) d.showModal();
  return d;
}

/** Sign-in / create-account dialog. Resolves to the user, or null if it was closed. */
function openAuthDialog(mode = "login") {
  return new Promise((resolve) => {
    let busy = false;
    const values = { name: "", email: "", password: "" };
    const render = (error = "") => {
      const reg = mode === "register";
      const d = showCloudDialog(`<form class="auth-form" novalidate>
        ${dialogHead(reg ? "Create an account" : "Sign in")}
        <div class="dlg-body">
          <p class="auth-lead">Save projects to the gamatutor server and open them again from any browser, with every saved version kept. The editor works without an account too.</p>
          <div class="seg" role="tablist" aria-label="Sign in or create an account">
            <button type="button" role="tab" data-mode="login" aria-selected="${!reg}">Sign in</button>
            <button type="button" role="tab" data-mode="register" aria-selected="${reg}">Create account</button>
          </div>
          ${reg ? `<div class="field"><label for="authName">Name</label><input id="authName" class="input" autocomplete="name" maxlength="100"></div>` : ""}
          <div class="field"><label for="authEmail">Email</label><input id="authEmail" class="input" type="email" autocomplete="email" spellcheck="false"></div>
          <div class="field"><label for="authPassword">Password</label><input id="authPassword" class="input" type="password" autocomplete="${reg ? "new-password" : "current-password"}">
            ${reg ? '<small class="hint">At least 8 characters</small>' : ""}</div>
          <p class="auth-error" role="alert">${esc(error)}</p>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button type="submit" class="btn btn-accent">${reg ? "Create account" : "Sign in"}</button>
        </div>
      </form>`);
      const f = d.querySelector("form");
      const field = (id) => f.querySelector("#" + id);
      if (reg) field("authName").value = values.name;
      field("authEmail").value = values.email;
      field("authPassword").value = values.password;
      const keep = () => {
        if (reg) values.name = field("authName").value;
        values.email = field("authEmail").value;
        values.password = field("authPassword").value;
      };
      $$("[data-mode]", f).forEach((b) => b.addEventListener("click", () => { keep(); mode = b.dataset.mode; render(); }));
      (reg && !values.name ? field("authName") : !values.email ? field("authEmail") : field("authPassword")).focus();

      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (busy) return;
        keep();
        const problem = reg && !values.name.trim() ? "Enter your name."
          : !/^\S+@\S+\.\S+$/.test(values.email.trim()) ? "Enter a valid email address."
            : reg && values.password.length < 8 ? "The password needs at least 8 characters."
              : !values.password ? "Enter your password." : "";
        if (problem) return render(problem);
        busy = true;
        const submit = f.querySelector('[type="submit"]');
        submit.disabled = true;
        submit.textContent = reg ? "Creating account…" : "Signing in…";
        try {
          const body = { email: values.email.trim(), password: values.password };
          if (reg) body.name = values.name.trim();
          const { token, user } = await api("POST", reg ? "/auth/register" : "/auth/login", body);
          setSession(token, user);
          renderCloud();
          d.close();
          toast(reg ? `Welcome, ${user.name}` : `Signed in as ${user.name}`, "user");
        } catch (err) {
          busy = false;
          render(err.message);
        }
      });
    };
    render();
    $("cloudDialog").onclose = () => resolve(account ? account.user : null);
  });
}

async function ensureSignedIn() {
  return account ? account.user : openAuthDialog();
}

/* ---- saving ---- */

/** Saves the open project as a new cloud version (or a new cloud project). Resolves true on success. */
async function saveToCloud({ overwrite = false } = {}) {
  if (!P || cloud.saving) return false;
  if (!(await ensureSignedIn())) return false;
  clearTimeout(saveTimer);
  saveNow();
  const link = cloudLink();
  const data = { app: "gamatutor", version: 1, project: P }; // what File › Save a copy writes
  const changesAtStart = cloud.changes;
  cloud.saving = true;
  renderCloud();
  let result;
  try {
    result = link
      ? await api("POST", `/projects/${link.projectId}/versions`, { data, baseVersion: overwrite ? undefined : link.versionNo })
      : await api("POST", "/projects", { data });
  } catch (err) {
    result = err;
  } finally {
    cloud.saving = false;
  }

  if (!(result instanceof Error)) {
    const { project } = result;
    // Edits made while the request was on its way are still unsaved.
    setCloudLink({ userId: account.user.id, projectId: project.id, versionNo: project.latestVersion, dirty: cloud.changes !== changesAtStart });
    toast(`Saved to cloud · version ${project.latestVersion}`, "cloud");
    return true;
  }

  renderCloud();
  const err = result;
  if (err.status === 409) {
    const latest = err.body.latestVersion;
    const v = await dialog({
      title: "This project changed somewhere else",
      body: `Version ${latest} was saved from another tab or device after the version you have open (version ${link.versionNo}).`,
      actions: [
        { label: "Cancel", value: false },
        { label: `Open version ${latest}`, value: "open" },
        { label: "Save mine as the newest", primary: true, value: "overwrite" },
      ],
    });
    if (v === "overwrite") return saveToCloud({ overwrite: true });
    if (v === "open") await openCloudProject(link.projectId);
    return false;
  }
  if (err.status === 404 && link) {
    setCloudLink(null);
    const v = await dialog({
      title: "No longer in the cloud",
      body: "This project was deleted from the cloud. It is still in this browser. Save it to the cloud as a new project?",
      actions: [{ label: "Not now", value: false }, { label: "Save as new", primary: true, value: true }],
    });
    return v ? saveToCloud() : false;
  }
  if (err.status !== 401) {
    toast(err.status === 413
      ? "This project is too big for the server (large images). Use File › Save a copy (.json) instead."
      : `Couldn't save to the cloud. ${err.message}`);
  }
  return false;
}

/* ---- opening ---- */

/** Asks before replacing a project that only exists in this browser. Resolves true to go ahead. */
async function confirmReplace() {
  const current = P || loadSaved();
  if (!current) return true;
  const link = cloudLink();
  if (link && !link.dirty) return true;
  const name = `“${esc(current.name)}”`;
  const v = await dialog({
    title: "Replace the project in this browser?",
    body: link
      ? `Your latest changes to ${name} aren't saved to the cloud. Opening another project replaces them.`
      : `${name} isn't saved to the cloud. Opening another project replaces it in this browser.`,
    actions: [
      { label: "Cancel", value: false },
      ...(P ? [{ label: "Save to cloud first", value: "save" }] : []),
      { label: "Replace it", primary: true, value: "replace" },
    ],
  });
  if (v === "save") return saveToCloud();
  return v === "replace";
}

/** Opens a cloud project (its latest version, or `versionNo`) in the editor. */
async function openCloudProject(projectId, versionNo = null) {
  let res;
  try {
    res = await api("GET", `/projects/${projectId}${versionNo ? `?version=${versionNo}` : ""}`);
  } catch (err) {
    if (err.status !== 401) toast(`Couldn't open the project. ${err.message}`);
    return false;
  }
  const older = res.versionNo !== res.project.latestVersion;
  startEditor(res.data.project);
  saveNow();
  // An older version is opened as unsaved changes on top of the latest, so saving makes it the newest.
  setCloudLink({ userId: account.user.id, projectId, versionNo: res.project.latestVersion, dirty: older });
  track("project_opened", older ? { version: res.versionNo } : null);
  toast(older
    ? `Opened version ${res.versionNo}. Save to cloud to make it the newest version.`
    : `Opened “${res.project.name}” from the cloud`, "cloud");
  return true;
}

function ago(iso) {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, secs] of [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]]) {
    if (Math.abs(s) >= secs) return rtf.format(Math.round(s / secs), unit);
  }
  return "just now";
}
const fmtDate = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Your cloud projects": open or delete. */
async function openCloudProjectsDialog() {
  if (!(await ensureSignedIn())) return;
  const d = showCloudDialog(`${dialogHead("Your cloud projects")}
    <div class="dlg-body"><div class="cloud-list" id="cloudList"><p class="cloud-empty">Loading…</p></div></div>
    <div class="dlg-foot"><button type="button" class="btn btn-ghost" data-close>Close</button></div>`);
  d.classList.add("wide");
  d.onclose = () => d.classList.remove("wide");
  const list = $("cloudList");

  const load = async () => {
    let projects;
    try {
      ({ projects } = await api("GET", "/projects"));
    } catch (err) {
      list.innerHTML = `<p class="cloud-empty">${esc(err.message)}</p><button type="button" class="btn btn-ghost sm" data-act="retry">Try again</button>`;
      return;
    }
    if (!projects.length) {
      list.innerHTML = '<p class="cloud-empty">No cloud projects yet. Open a project and choose <b>File › Save to cloud</b>.</p>';
      return;
    }
    const openId = cloudLink() && cloudLink().projectId;
    list.innerHTML = projects.map((p) => `
      <div class="cloud-row" data-id="${p.id}" data-name="${esc(p.name)}">
        <div class="cloud-row-main">
          <strong>${esc(p.name)}${p.id === openId ? '<span class="cloud-tag">Open now</span>' : ""}</strong>
          <small>${p.width} × ${p.height} · ${round(p.duration, 2)}s · ${plural(p.objectCount, "object")} · version ${p.latestVersion} · saved ${ago(p.updatedAt)}</small>
        </div>
        <button type="button" class="icon-btn" data-act="delete" title="Delete from the cloud" aria-label="Delete ${esc(p.name)}">${icon("trash")}</button>
        <button type="button" class="btn btn-accent sm" data-act="open">Open</button>
      </div>`).join("");
  };

  list.onclick = async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "retry") return load();
    const row = b.closest(".cloud-row");
    const id = +row.dataset.id;
    const name = row.dataset.name;
    if (b.dataset.act === "open") {
      if (!(await confirmReplace())) return;
      d.close();
      await openCloudProject(id);
    } else if (b.dataset.act === "delete") {
      const ok = await dialog({
        title: "Delete from the cloud?",
        body: `“${esc(name)}” and all its saved versions will be deleted from the server. This can't be undone. A project open in this browser stays here.`,
        actions: [{ label: "Cancel", value: false }, { label: "Delete", primary: true, value: true }],
      });
      if (!ok) return;
      try {
        await api("DELETE", `/projects/${id}`);
      } catch (err) {
        if (err.status !== 401) toast(`Couldn't delete it. ${err.message}`);
        return;
      }
      if (cloudLink() && cloudLink().projectId === id) setCloudLink(null);
      toast(`Deleted “${name}” from the cloud`, "trash");
      load();
    }
  };
  load();
}

/** Every saved version of the open cloud project; any of them can be opened. */
async function openVersionsDialog() {
  const link = cloudLink();
  if (!link) return toast("Save this project to the cloud to keep a version history");
  const d = showCloudDialog(`${dialogHead("Version history")}
    <div class="dlg-body"><p class="auth-lead">Every time you save to the cloud, a new version is kept. Opening an older one doesn't remove anything: save it to make it the newest version.</p>
    <div class="cloud-list" id="cloudList"><p class="cloud-empty">Loading…</p></div></div>
    <div class="dlg-foot"><button type="button" class="btn btn-ghost" data-close>Close</button></div>`);
  const list = $("cloudList");
  let versions;
  try {
    ({ versions } = await api("GET", `/projects/${link.projectId}/versions`));
  } catch (err) {
    list.innerHTML = `<p class="cloud-empty">${esc(err.message)}</p>`;
    return;
  }
  list.innerHTML = versions.map((v, i) => `
    <div class="cloud-row" data-version="${v.versionNo}">
      <div class="cloud-row-main">
        <strong>Version ${v.versionNo}${i === 0 ? '<span class="cloud-tag">Newest</span>' : ""}</strong>
        <small>${fmtDate(v.savedAt)} · ${round(v.duration, 2)}s · ${plural(v.objectCount, "object")}</small>
      </div>
      <button type="button" class="btn btn-ghost sm" data-act="open">Open</button>
    </div>`).join("");
  list.onclick = async (e) => {
    const b = e.target.closest('[data-act="open"]');
    if (!b) return;
    if (!(await confirmReplace())) return;
    d.close();
    await openCloudProject(link.projectId, +b.closest(".cloud-row").dataset.version);
  };
}

/* ---- UI ---- */

function cloudMenuItems() {
  if (!account) return [{ label: "Sign in to save to the cloud…", icon: "user", action: () => openAuthDialog() }];
  return [
    { label: "Save to cloud", icon: "cloud", kbd: "Ctrl+S", action: saveToCloud },
    { label: "Open from cloud…", icon: "download", action: openCloudProjectsDialog },
    { label: "Version history…", icon: "history", disabled: !cloudLink(), action: openVersionsDialog },
  ];
}

function openAccountMenu(anchor) {
  if (!account) return openAuthDialog();
  const { user } = account;
  openMenu(anchor, [
    { label: esc(user.name), desc: esc(user.email), icon: "user", disabled: true, action: () => {} },
    "sep",
    ...cloudMenuItems(),
    "sep",
    { label: "Sign out", icon: "logOut", action: signOut },
  ], { align: "right" });
}

function renderCloud() {
  const user = account && account.user;

  const btn = $("accountBtn");
  btn.classList.toggle("signed-in", !!user);
  btn.innerHTML = user ? `<span class="avatar">${esc(initials(user.name))}</span>` : `${icon("user")}<span>Sign in</span>`;
  btn.title = user ? `${user.name} (${user.email})` : "Sign in to save projects to the cloud";
  btn.setAttribute("aria-label", user ? `Account: ${user.name}` : "Sign in");

  const st = $("cloudState");
  st.classList.toggle("hidden", !user);
  if (user) {
    const l = cloudLink();
    const [cls, text, tip] = cloud.saving ? ["busy", "Saving to cloud…", ""]
      : !l ? ["off", "Not in cloud", "Save to cloud (Ctrl+S)"]
        : l.dirty ? ["dirty", `Cloud v${l.versionNo} · unsaved`, "Save to cloud (Ctrl+S)"]
          : ["ok", `In cloud · v${l.versionNo}`, "Version history"];
    st.className = `cloud-state ${cls}`;
    st.innerHTML = `${icon("cloud")}<span>${text}</span>`;
    st.title = tip;
    st.disabled = cloud.saving;
  }

  const el = $("setupAccount");
  el.innerHTML = user
    ? `<span class="avatar">${esc(initials(user.name))}</span>
       <span class="setup-account-text"><strong>${esc(user.name)}</strong><small>${esc(user.email)}</small></span>
       <button type="button" class="btn btn-ghost sm" data-act="open">${icon("cloud")} Open from cloud</button>
       <button type="button" class="link-btn" data-act="signout">Sign out</button>`
    : `<span class="setup-account-icon">${icon("cloud")}</span>
       <span class="setup-account-text"><strong>Keep your projects in the cloud</strong><small>Sign in to save them on the server, with every version kept.</small></span>
       <button type="button" class="btn btn-ghost sm" data-act="signin">Sign in</button>`;
}

function initCloud() {
  $("accountBtn").addEventListener("click", (e) => openAccountMenu(e.currentTarget));
  $("cloudState").addEventListener("click", () => {
    const l = cloudLink();
    if (l && !l.dirty) openVersionsDialog();
    else saveToCloud();
  });
  $("setupAccount").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (b.dataset.act === "signin") openAuthDialog();
    else if (b.dataset.act === "signout") signOut();
    else if (b.dataset.act === "open") openCloudProjectsDialog();
  });
  renderCloud();
  // Check the saved session is still valid. If the server is down, stay signed in quietly.
  if (account) {
    api("GET", "/auth/me").then(({ user }) => { setSession(account.token, user); renderCloud(); }).catch(() => {});
  }
}
