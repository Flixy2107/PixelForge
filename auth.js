(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const authForm = $("#auth-form"), authMessage = $("#auth-message"), authSubmit = $("#auth-submit");
  const authTabs = document.querySelector(".auth-tabs"), resetButton = $("#auth-reset");
  const nameWrap = $("#auth-name-wrap"), emailInput = $("#auth-email"), passwordInput = $("#auth-password");
  const accountBar = $("#account-bar"), accountSettings = $("#account-settings"), accountMessage = $("#account-message");
  const PRODUCTION_URL = "https://flixy2107.github.io/PixelForge/";
  const redirectUrl = () => (location.protocol === "http:" || location.protocol === "https:")
    ? new URL("./", location.href).href : PRODUCTION_URL;
  const projectUrl = window.PIXELFORGE_SUPABASE_URL;
  const publishableKey = window.PIXELFORGE_SUPABASE_ANON_KEY;
  let supabase = null, mode = "signin", pendingEmail = "", resendInterval = null, currentUser = null;

  function friendlyError(error) {
    const message = String(error?.message || "Something went wrong. Please try again.");
    if (/rate limit|email rate exceeded|too many requests/i.test(message)) return "Too many email requests. Please wait before trying again.";
    if (/email not confirmed/i.test(message)) return "Please confirm your email first. Check your inbox or request another confirmation email.";
    if (/invalid login credentials/i.test(message)) return "Email or password is incorrect. Check both and try again.";
    if (/password.*(weak|short|least)/i.test(message)) return "Choose a stronger password with at least 8 characters.";
    return message;
  }
  function setMessage(text, type = "") {
    authMessage.textContent = text;
    authMessage.className = "auth-message " + type;
  }
  function setAccountMessage(text, type = "") {
    accountMessage.textContent = text;
    accountMessage.className = "auth-message " + type;
  }
  function setMode(nextMode) {
    mode = nextMode;
    document.querySelectorAll("[data-auth-mode]").forEach((button) => button.classList.toggle("active", button.dataset.authMode === mode));
    nameWrap.hidden = mode !== "signup";
    authSubmit.textContent = mode === "signup" ? "Create account" : "Sign in";
    passwordInput.autocomplete = mode === "signup" ? "new-password" : "current-password";
    passwordInput.minLength = mode === "signup" ? 8 : 1;
    resetButton.hidden = mode === "signup";
    setMessage("");
  }
  function restoreAuthForm(nextMode = "signin") {
    $("#auth-verification")?.setAttribute("hidden", "");
    $("#auth-recovery")?.setAttribute("hidden", "");
    authForm.hidden = false;
    authTabs.hidden = false;
    resetButton.hidden = nextMode === "signup";
    setMode(nextMode);
  }
  function showSignedIn(user) {
    if (!user) return;
    currentUser = user;
    portal.hidden = true;
    accountPlan = "loading";
    $("#account-plan").textContent = "Checking…";
    document.body.classList.add("authenticated");
    accountBar.hidden = false;
    $("#account-email").textContent = user.email || "Signed in";
    $("#account-settings-email").textContent = user.email || "Signed in";
    $("#account-display-name").value = user.user_metadata?.display_name || "";
    $("#auth-verification")?.setAttribute("hidden", "");
    $("#auth-recovery")?.setAttribute("hidden", "");
    window.setTimeout(() => loadAccountPlan(user.id), 0);
  }
  function showSignedOut() {
    closeSubscription();
    currentUser = null;
    clearTimeout(planTimer);
    portal.hidden = true;
    accountPlan = "free";
    document.body.classList.remove("authenticated");
    accountBar.hidden = true;
    accountSettings.hidden = true;
    renderUsageRows([]);
  }
  let planRequest = 0;
  let planTimer;
  const portal = $("#sandbox-portal");
  portal.addEventListener("click", () => startBilling(portal, "portal"));

  async function loadAccountPlan(userId) {
    if (!supabase || currentUser?.id !== userId) return;
    const request = ++planRequest;
    clearTimeout(planTimer);
    const { data, error } = await supabase.functions.invoke("stripe-billing", { body: { action: "status" } })
      .catch(() => ({ data: null, error: true }));
    if (request !== planRequest || currentUser?.id !== userId) return;
    const active = !error && data?.pro === true && data.status === "active" && Date.parse(data.paid_until) > Date.now();
    accountPlan = active ? "pro" : "free";
    $("#account-plan").textContent = error ? "Unable to verify test plan" : active ? "Pro (TEST MODE)" : "Free";
    portal.hidden = !data?.status;
    refreshUsage();
    const tab = document.querySelector(".nav-tab.is-active")?.dataset.tab;
    if (!active && proToolNames[tab] && accountSettings.hidden) showSubscription(tab);
    if (active) {
      closeSubscription();
      planTimer = setTimeout(() => loadAccountPlan(userId),
        Math.min(300000, Date.parse(data.paid_until) - Date.now() + 100));
    }
  }

  let accountPlan = "free";
  const freeToolNames = {
    colors: "Color Generator",
    gradients: "Gradient Maker",
    fonts: "Font Pairings",
    components: "UI Components",
    contrast: "Contrast Checker"
  };
  const proToolNames = {
    shadows: "Shadow Generator",
    radius: "Border Radius Generator",
    playground: "CSS Playground",
    inspiration: "Design Inspiration"
  };
  let usageRefreshTimer = null;

  function updateUsageCountdowns() {
    document.querySelectorAll(".usage-reset[data-reset-at]").forEach((el) => {
      const remainingMs = new Date(el.dataset.resetAt).getTime() - Date.now();
      if (remainingMs <= 0) {
        el.textContent = "Reset available — refresh your usage";
        return;
      }
      const totalSeconds = Math.floor(remainingMs / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      el.textContent = "Resets in " + days + "d " + hours + "h " + minutes + "m " + seconds + "s";
    });
  }

  function renderUsageRows(rows = []) {
    const host = $("#account-usage-list");
    if (!host) return;
    if (accountPlan === "pro") {
      host.innerHTML = '<p class="account-detail">TEST MODE · Pro plan: unlimited access to all nine tools.</p>';
      return;
    }
    const byTool = new Map(rows.map((row) => [row.tool, row]));
    host.innerHTML = "";
    Object.entries(freeToolNames).forEach(([tool, name]) => {
      const row = byTool.get(tool);
      const used = row ? Number(row.uses) : 0;
      const resetAt = row ? new Date(new Date(row.window_started_at).getTime() + 72 * 60 * 60 * 1000) : null;
      const remaining = Math.max(0, 5 - used);
      const item = document.createElement("div");
      item.className = "usage-row";
      const title = document.createElement("div");
      title.className = "usage-row-title";
      const label = document.createElement("strong");
      label.textContent = name;
      const count = document.createElement("span");
      count.textContent = remaining + " / 5 left";
      title.append(label, count);
      const track = document.createElement("div");
      track.className = "usage-track";
      const fill = document.createElement("span");
      fill.style.width = (used / 5 * 100) + "%";
      track.appendChild(fill);
      const reset = document.createElement("small");
      reset.className = "usage-reset";
      if (resetAt) reset.dataset.resetAt = resetAt.toISOString();
      reset.textContent = resetAt ? "" : "Resets 72 hours after your first use";
      item.append(title, track, reset);
      host.appendChild(item);
    });
    updateUsageCountdowns();
    if (usageRefreshTimer) window.clearInterval(usageRefreshTimer);
    usageRefreshTimer = window.setInterval(updateUsageCountdowns, 1000);
  }

  async function refreshUsage() {
    if (!supabase || !currentUser) return;
    const { data, error } = await supabase.from("tool_usage")
      .select("tool,uses,window_started_at")
      .eq("user_id", currentUser.id);
    if (!error) renderUsageRows(data || []);
  }

  function ensureQuotaNotice(panel) {
    let notice = panel.querySelector(".pf-quota-notice");
    if (!notice) {
      notice = document.createElement("p");
      notice.className = "pf-quota-notice";
      notice.setAttribute("role", "status");
      const header = panel.querySelector(".panel-header");
      (header || panel).appendChild(notice);
    }
    return notice;
  }

  function showSubscription(tab) {
    accountSettings.hidden = true;
    let page = $("#subscription");
    if (!page) {
      page = document.createElement("section");
      page.id = "subscription";
      page.setAttribute("aria-labelledby", "subscription-title");
      page.innerHTML = `
        <p class="auth-eyebrow">PIXELFORGE PRO · TEST MODE</p>
        <h2 id="subscription-title" tabindex="-1">Choose a test subscription</h2>
        <p id="subscription-tool"></p>
        <p>TEST MODE · No real charges. Use Stripe test details only. Test subscriptions renew until canceled.</p>
        <div class="plans">
          <article class="pf-plan">
            <h3>Free</h3>
            <strong>$0</strong>
            <p>Forever</p>
            <ul><li>Colors and Gradients</li><li>Fonts and Components</li><li>Contrast Checker</li><li>5 uses per tool every 72 hours</li></ul>
            <button type="button" id="subscription-back">Back to tools</button>
          </article>
          <article class="pf-plan featured">
            <h3>Pro Annual</h3>
            <strong>$44.99</strong>
            <p>Billed once a year</p>
            <ul><li>Everything in Pro Monthly</li><li>Unlimited use of all nine tools</li><li>One payment per year</li></ul>
            <button type="button" data-billing="annual" class="pf-subscribe">TEST MODE · Subscribe</button>
          </article>
          <article class="pf-plan">
            <h3>Pro Monthly</h3>
            <strong>$4.99</strong>
            <p>Billed monthly</p>
            <ul><li>All nine design tools</li><li>Unlimited tool use</li><li>Shadow and border radius generators</li><li>CSS Playground and Design Inspiration</li></ul>
            <button type="button" data-billing="monthly" class="pf-subscribe">TEST MODE · Subscribe</button>
          </article>
        </div>`;
      $(".main-content").before(page);
      $("#subscription-back").addEventListener("click", () => {
        const selected = document.querySelector(".nav-tab.is-active")?.dataset.tab;
        if (proToolNames[selected] && accountPlan !== "pro") $("#nav-colors").click();
        else closeSubscription();
      });
      page.querySelectorAll(".pf-subscribe").forEach(button => {
        button.addEventListener("click", () => openCheckout(button));
      });
    }
    $("#pf-checkout")?.close();
    $("#subscription-tool").textContent = proToolNames[tab] + " requires a Pro subscription.";
    $(".main-content").hidden = true;
    page.hidden = false;
    $("#subscription-title").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  async function startBilling(button, action) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "TEST MODE · Opening Stripe…";
    try {
      const { data, error } = await supabase.functions.invoke("stripe-billing", { body: { action } });
      if (error) throw error;
      const url = new URL(data.url);
      const host = action === "portal" ? "billing.stripe.com" : "checkout.stripe.com";
      if (url.origin !== "https://" + host) throw new Error("Unexpected billing destination");
      if (data.test !== true) throw new Error("Sandbox required");
      location.assign(url.href);
    } catch {
      alert("TEST MODE · Billing is unavailable. No payment was taken.");
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  function openCheckout(button) {
    startBilling(button, button.dataset.billing);
  }

  function closeSubscription() {
    const page = $("#subscription");
    if (!page || page.hidden) return;
    $("#pf-checkout")?.close();
    page.hidden = true;
    $(".main-content").hidden = false;
  }

  function installToolAccessControl() {
    // Pro tools are navigation-locked until a trusted server-side profile says Pro.
    document.addEventListener("click", (event) => {
      const nav = event.target.closest(".nav-tab[data-tab]");
      if (!nav) return;
      const tab = nav.dataset.tab;
      if (proToolNames[tab] && accountPlan !== "pro") {
        event.preventDefault();
        event.stopImmediatePropagation();
        showSubscription(tab);
        return;
      }
      closeSubscription();
    }, true);

    const approvedClicks = new WeakSet();
    document.addEventListener("click", async (event) => {
      const panel = event.target.closest(".tool-panel[data-panel]");
      if (!panel) return;
      const tool = panel.dataset.panel;
      if (!freeToolNames[tool]) return;
      const action = event.target.closest("button, .swatch-card");
      if (!action) return;
      if (approvedClicks.has(action)) {
        approvedClicks.delete(action);
        return;
      }
      if (accountPlan === "pro") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const notice = ensureQuotaNotice(panel);
      if (accountPlan === "loading") {
        notice.textContent = "Checking your subscription. Please try that action again in a moment.";
        return;
      }
      action.setAttribute("aria-busy", "true");
      try {
        const { data, error } = await supabase.rpc("consume_tool_use", { p_tool: tool });
        if (error) throw error;
        if (!data || data.allowed !== true) {
          const reset = data?.reset_at ? new Date(data.reset_at).toLocaleString() : "after your 72-hour window";
          notice.textContent = "You've used all 5 free uses for " + freeToolNames[tool] + ". Your allowance resets " + reset + ". Upgrade to Pro for unlimited access.";
          return;
        }
        if (typeof data.remaining === "number") {
          notice.textContent = data.remaining + " free uses remaining for " + freeToolNames[tool] + ".";
        } else {
          notice.textContent = "Pro access confirmed.";
        }
        approvedClicks.add(action);
        action.click();
        refreshUsage();
      } catch (error) {
        notice.textContent = friendlyError(error) + " This tool action was not run.";
      } finally {
        action.removeAttribute("aria-busy");
      }
    }, true);
  }

  function createVerificationPanel() {
    let panel = $("#auth-verification");
    if (panel) return panel;
    panel = document.createElement("section");
    panel.id = "auth-verification";
    panel.className = "auth-extra-panel";
    panel.hidden = true;
    panel.innerHTML = '<h2>Check your email</h2>' +
      '<p class="auth-copy">We sent a confirmation message to <strong id="auth-pending-email"></strong>.</p>' +
      '<p class="auth-help">If the message contains a 6-digit code, enter it below. If it contains a confirmation button or link, click that instead. Check Junk or Spam if it is missing.</p>' +
      '<form id="auth-verify-form"><label class="auth-field">Email confirmation code' +
      '<input id="auth-verify-token" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="Enter the code from your email" /></label>' +
      '<button class="auth-submit" id="auth-verify-submit" type="submit">Verify email</button></form>' +
      '<p class="auth-message" id="auth-verify-message" role="status" aria-live="polite"></p>' +
      '<button class="auth-link" id="auth-resend" type="button">Resend confirmation email</button>' +
      '<button class="auth-link" id="auth-back-signin" type="button">Back to sign in</button>';
    authForm.insertAdjacentElement("afterend", panel);

    $("#auth-verify-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const token = $("#auth-verify-token").value.trim();
      const status = $("#auth-verify-message"), button = $("#auth-verify-submit");
      if (!pendingEmail) { status.textContent = "Enter the email address you used to create the account."; return; }
      if (!token) { status.textContent = "Enter the code from your confirmation email, or click the link in that email."; return; }
      button.disabled = true;
      status.textContent = "Verifying your email…";
      try {
        const { data, error } = await supabase.auth.verifyOtp({ email: pendingEmail, token, type: "signup" });
        if (error) throw error;
        if (data.session?.user) {
          showSignedIn(data.session.user);
          status.textContent = "Email confirmed. Your account is ready.";
        } else {
          restoreAuthForm("signin");
          setMessage("Email confirmed. You can now sign in.", "success");
        }
      } catch (error) { status.textContent = friendlyError(error); }
      finally { button.disabled = false; }
    });

    $("#auth-resend").addEventListener("click", async () => {
      const button = $("#auth-resend"), status = $("#auth-verify-message");
      if (!pendingEmail) return;
      button.disabled = true;
      status.textContent = "Requesting another confirmation email…";
      try {
        const { error } = await supabase.auth.resend({
          type: "signup", email: pendingEmail, options: { emailRedirectTo: redirectUrl() }
        });
        if (error) throw error;
        let seconds = 60;
        status.textContent = "Supabase accepted the request. Check your inbox and Spam folder. You can resend again in 60 seconds.";
        button.textContent = "Resend available in " + seconds + "s";
        resendInterval = window.setInterval(() => {
          seconds -= 1;
          if (seconds <= 0) {
            window.clearInterval(resendInterval);
            resendInterval = null;
            button.disabled = false;
            button.textContent = "Resend confirmation email";
          } else button.textContent = "Resend available in " + seconds + "s";
        }, 1000);
      } catch (error) {
        status.textContent = friendlyError(error);
        button.disabled = false;
      }
    });
    $("#auth-back-signin").addEventListener("click", () => restoreAuthForm("signin"));
    return panel;
  }
  function showVerification(email) {
    pendingEmail = email;
    authForm.hidden = true;
    authTabs.hidden = true;
    resetButton.hidden = true;
    const panel = createVerificationPanel();
    panel.hidden = false;
    $("#auth-pending-email").textContent = email;
    $("#auth-verify-token").value = "";
    $("#auth-verify-message").textContent = "";
  }

  function createRecoveryPanel() {
    let panel = $("#auth-recovery");
    if (panel) return panel;
    panel = document.createElement("section");
    panel.id = "auth-recovery";
    panel.className = "auth-extra-panel";
    panel.hidden = true;
    panel.innerHTML = '<h2>Choose a new password</h2>' +
      '<p class="auth-copy">Enter a new password for your PixelForge account.</p>' +
      '<form id="auth-recovery-form">' +
      '<label class="auth-field">New password<input id="auth-recovery-password" type="password" minlength="8" autocomplete="new-password" required placeholder="At least 8 characters" /></label>' +
      '<label class="auth-field">Confirm new password<input id="auth-recovery-confirm" type="password" minlength="8" autocomplete="new-password" required placeholder="Enter it again" /></label>' +
      '<button class="auth-submit" id="auth-recovery-submit" type="submit">Update password</button></form>' +
      '<p class="auth-message" id="auth-recovery-message" role="status" aria-live="polite"></p>';
    authForm.insertAdjacentElement("afterend", panel);

    $("#auth-recovery-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const password = $("#auth-recovery-password").value;
      const confirm = $("#auth-recovery-confirm").value;
      const status = $("#auth-recovery-message"), button = $("#auth-recovery-submit");
      if (password.length < 8) { status.textContent = "Use at least 8 characters for your new password."; return; }
      if (password !== confirm) { status.textContent = "The passwords do not match."; return; }
      button.disabled = true;
      status.textContent = "Updating your password…";
      try {
        const { data, error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        $("#auth-recovery-password").value = "";
        $("#auth-recovery-confirm").value = "";
        panel.hidden = true;
        authTabs.hidden = false;
        authForm.hidden = false;
        resetButton.hidden = false;
        setMode("signin");
        if (data.user) showSignedIn(data.user);
        accountSettings.hidden = false;
        setAccountMessage("Your password has been updated.", "success");
      } catch (error) { status.textContent = friendlyError(error); }
      finally { button.disabled = false; }
    });
    return panel;
  }
  function showRecovery() {
    authForm.hidden = true;
    authTabs.hidden = true;
    resetButton.hidden = true;
    const panel = createRecoveryPanel();
    panel.hidden = false;
    $("#auth-recovery-message").textContent = "";
    $("#auth-recovery-password").focus();
  }

  function bindAccountSettings() {
    $("#account-open").addEventListener("click", () => {
      closeSubscription();
      if (currentUser) loadAccountPlan(currentUser.id);
    });
    $("#account-open").addEventListener("click", () => {
      accountSettings.hidden = false;
      setAccountMessage("");
      $("#account-display-name").value = currentUser?.user_metadata?.display_name || "";
      refreshUsage();
      accountSettings.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#account-close").addEventListener("click", () => { accountSettings.hidden = true; });
    $("#account-profile-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!currentUser) return;
      const displayName = $("#account-display-name").value.trim();
      const button = event.currentTarget.querySelector("button[type=submit]");
      button.disabled = true;
      setAccountMessage("Saving your display name…");
      try {
        const { data, error } = await supabase.auth.updateUser({ data: { display_name: displayName } });
        if (error) throw error;
        currentUser = data.user || currentUser;
        $("#account-email").textContent = currentUser.email || "Signed in";
        setAccountMessage("Display name saved.", "success");
      } catch (error) { setAccountMessage(friendlyError(error), "error"); }
      finally { button.disabled = false; }
    });
    $("#account-password-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const password = $("#account-new-password").value, confirm = $("#account-confirm-password").value;
      if (password.length < 8) return setAccountMessage("Use at least 8 characters for your new password.", "error");
      if (password !== confirm) return setAccountMessage("The passwords do not match.", "error");
      const button = event.currentTarget.querySelector("button[type=submit]");
      button.disabled = true;
      setAccountMessage("Updating password…");
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        $("#account-new-password").value = "";
        $("#account-confirm-password").value = "";
        setAccountMessage("Password updated successfully.", "success");
      } catch (error) { setAccountMessage(friendlyError(error), "error"); }
      finally { button.disabled = false; }
    });
    $("#sign-out").addEventListener("click", async () => {
      const button = $("#sign-out");
      button.disabled = true;
      setAccountMessage("Signing out…");
      try {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
        accountSettings.hidden = true;
        showSignedOut();
        restoreAuthForm("signin");
        setMessage("You have been signed out.", "success");
      } catch (error) { setAccountMessage(friendlyError(error), "error"); }
      finally { button.disabled = false; }
    });
  }

  if (!window.supabase || !projectUrl || !publishableKey ||
      !projectUrl.startsWith("https://") || !publishableKey.startsWith("sb_publishable_")) {
    showSignedOut();
    setMessage("PixelForge sign-in is not configured. Check the project URL and publishable key in supabase-config.js.", "error");
    authSubmit.disabled = true;
    resetButton.disabled = true;
    return;
  }

  supabase = window.supabase.createClient(projectUrl, publishableKey, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, flowType: "implicit" }
  });
  bindAccountSettings();
  installToolAccessControl();
  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.addEventListener("click", () => restoreAuthForm(button.dataset.authMode));
  });
  setMode("signin");

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      currentUser = session?.user || null;
      showRecovery();
      return;
    }
    if (session?.user) showSignedIn(session.user);
    else if (event === "SIGNED_OUT" || event === "INITIAL_SESSION") showSignedOut();
  });

  supabase.auth.getSession().then(({ data, error }) => {
    if (error) setMessage(friendlyError(error), "error");
    if (location.hash.includes("type=recovery")) {
      currentUser = data.session?.user || null;
      showRecovery();
      return;
    }
    if (data.session?.user) showSignedIn(data.session.user);
    if (location.hash.includes("access_token") && location.hash.includes("type=signup")) {
      setMessage("Your email has been confirmed. Your PixelForge account is ready.", "success");
    }
  }).catch((error) => setMessage(friendlyError(error), "error"));

  document.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      $("#auth-verification")?.setAttribute("hidden", "");
      $("#auth-recovery")?.setAttribute("hidden", "");
    });
  });

  authForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = emailInput.value.trim().toLowerCase(), password = passwordInput.value;
    if (!email || !password) return setMessage("Enter your email and password.", "error");
    if (mode === "signup" && password.length < 8) return setMessage("Use a password with at least 8 characters.", "error");
    authSubmit.disabled = true;
    setMessage(mode === "signup" ? "Creating your account…" : "Signing in…");
    try {
      if (mode === "signup") {
        const displayName = $("#auth-name").value.trim();
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { data: { display_name: displayName }, emailRedirectTo: redirectUrl() }
        });
        if (error) throw error;
        if (data.session?.user) {
          showSignedIn(data.session.user);
          setMessage("Your account has been created.", "success");
        } else showVerification(email);
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        showSignedIn(data.user);
        setMessage("Signed in successfully.", "success");
      }
    } catch (error) { setMessage(friendlyError(error), "error"); }
    finally { authSubmit.disabled = false; }
  });

  resetButton.addEventListener("click", async () => {
    const email = emailInput.value.trim().toLowerCase();
    if (!email) return setMessage("Enter your email address first, then select Forgot password.", "error");
    resetButton.disabled = true;
    setMessage("Requesting a password reset email…");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
      if (error) throw error;
      setMessage("If an account exists for that address, a password-reset email has been sent. Check your inbox and Spam folder.", "success");
    } catch (error) { setMessage(friendlyError(error), "error"); }
    finally { resetButton.disabled = false; }
  });
})();