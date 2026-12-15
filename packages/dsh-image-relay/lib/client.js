window.__ModuleLoader__.load({
  id: "dsh-image-relay",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const react = require("react");
    const h = react.createElement;

    /** 必须等于 profile 里 cordis.patch.yml 的 entry id（settings 域按 entry id 建表单）。 */
    const ENTRY_ID = "image-relay";
    const STYLE_ID = "dsh-image-relay-settings-css";

    const SUMMARY = "把只支持 chat/completions 的绘图中转站，包装成 dsh-image-gen 能直接用的标准 OpenAI 图像接口。";

    const FIELDS = [
      {
        field: "enabled",
        kind: "toggle",
        label: "启用兼容层",
        hint: "关闭后立即停止监听本地端口（正在进行的请求不受影响）。",
      },
      {
        field: "baseUrl",
        kind: "text",
        label: "中转站地址",
        hint: "不要带 /v1，例如 https://api.zhangsan.shop",
      },
      {
        field: "model",
        kind: "text",
        label: "模型名",
        hint: "中转站 /v1/models 里列出的名字，例如 auto-image。",
      },
      {
        field: "port",
        kind: "number",
        label: "本地端口",
        hint: "默认 8747；端口改动需要重启 DSH 才会重新绑定。",
      },
      {
        field: "credentialRef",
        kind: "text",
        label: "凭据引用名",
        hint: "API Key 在凭据库里的键名，默认 DSH_IMAGE_RELAY_KEY；改这里不会搬动已存的 Key，换名字要重新填一次。",
      },
      {
        field: "style",
        kind: "text",
        label: "附加画风提示词",
        hint: "会追加到每次绘图请求，留空表示不追加。",
      },
      {
        field: "timeoutMs",
        kind: "number",
        label: "上游超时（毫秒）",
        hint: "默认 300000（5 分钟）；中转站慢时可调大。",
      },
    ];

    function injectStyles() {
      if (typeof document === "undefined") return;
      if (document.getElementById(STYLE_ID) !== null) return;
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = [
        ".dshir-form{display:flex;flex-direction:column;gap:14px;padding:4px 0 2px}",
        ".dshir-intro{margin:0;font-size:12px;line-height:1.6;opacity:.68}",
        ".dshir-key{display:flex;flex-direction:column;gap:7px;padding:12px 13px;border-radius:10px;border:1px solid rgba(127,127,127,.24);background:rgba(127,127,127,.06)}",
        ".dshir-key-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
        ".dshir-badge{font-size:11px;padding:1px 8px;border-radius:999px;border:1px solid rgba(127,127,127,.35);opacity:.8}",
        ".dshir-badge-on{color:#3f9d6d;border-color:rgba(63,157,109,.55);opacity:1}",
        ".dshir-badge-off{color:#e05a4d;border-color:rgba(224,90,77,.5);opacity:1}",
        ".dshir-key-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
        ".dshir-btn{font:inherit;font-size:12.5px;font-weight:600;padding:5px 13px;border-radius:8px;cursor:pointer;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit}",
        ".dshir-btn:disabled{opacity:.45;cursor:default}",
        ".dshir-btn-primary{border:none;background:#4f7cff;color:#fff}",
        ".dshir-btn-primary:disabled{background:rgba(127,127,127,.3);color:inherit}",
        ".dshir-keymsg{font-size:11.5px;line-height:1.5}",
        ".dshir-row{display:flex;flex-direction:column;gap:5px}",
        ".dshir-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
        ".dshir-label{font-size:13px;font-weight:600}",
        ".dshir-flag{font-size:11px;padding:1px 6px;border-radius:999px;border:1px solid rgba(127,127,127,.35);opacity:.75}",
        ".dshir-reset{margin-left:auto;font-size:11px;background:none;border:none;padding:0;cursor:pointer;color:inherit;opacity:.55;text-decoration:underline}",
        ".dshir-reset:hover{opacity:.9}",
        ".dshir-input{font:inherit;font-size:13px;padding:6px 9px;border-radius:8px;border:1px solid rgba(127,127,127,.32);background:rgba(127,127,127,.08);color:inherit;width:100%;box-sizing:border-box}",
        ".dshir-input:focus{outline:none;border-color:rgba(79,124,255,.7);background:rgba(127,127,127,.12)}",
        ".dshir-input:disabled{opacity:.55}",
        ".dshir-toggle{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;cursor:pointer}",
        ".dshir-hint{font-size:11.5px;line-height:1.55;opacity:.62}",
        ".dshir-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:2px}",
        ".dshir-status{font-size:12px;opacity:.8}",
        ".dshir-status-bad{color:#e05a4d;opacity:1}",
        ".dshir-status-ok{color:#3f9d6d;opacity:1}",
        ".dshir-save{font:inherit;font-size:13px;font-weight:600;padding:6px 16px;border-radius:8px;border:none;cursor:pointer;background:#4f7cff;color:#fff}",
        ".dshir-save:disabled{background:rgba(127,127,127,.3);color:inherit;cursor:default}",
      ].join("\n");
      document.head.appendChild(style);
    }

    /** 显示用文本：开关转成布尔，其余转字符串；未设置显示空串。 */
    function formatValue(field, value) {
      if (field.kind === "toggle") return value === true;
      if (value === undefined || value === null) return "";
      return String(value);
    }

    /** 把输入框文本转成一条写操作；数字非法时返回 undefined 阻止保存。 */
    function parseValue(field, text) {
      if (field.kind === "toggle") return { op: "set", path: [field.field], value: text === true };
      const trimmed = String(text).trim();
      if (field.kind === "number") {
        if (trimmed === "") return { op: "unset", path: [field.field] };
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) return undefined;
        return { op: "set", path: [field.field], value: parsed };
      }
      if (trimmed === "") return { op: "unset", path: [field.field] };
      return { op: "set", path: [field.field], value: trimmed };
    }

    function errorText(error) {
      if (error === null || error === undefined) return "未知错误";
      if (typeof error === "string") return error;
      if (error.message) return String(error.message);
      return String(error);
    }

    function Row(props) {
      const { field, value, draft, dirty, overridden, disabled } = props;
      const controlId = "dshir-" + field.field;
      const shown = draft === undefined ? value : draft;
      const onReset = () => props.reset(field.field);

      const head = h(
        "div",
        { className: "dshir-head" },
        h("label", { className: "dshir-label", htmlFor: controlId }, field.label),
        overridden ? h("span", { className: "dshir-flag" }, "已自定义") : null,
        dirty ? h("span", { className: "dshir-flag" }, "未保存") : null,
        overridden ? h("button", { type: "button", className: "dshir-reset", onClick: onReset, disabled }, "恢复默认") : null,
      );

      const control =
        field.kind === "toggle"
          ? h(
              "label",
              { className: "dshir-toggle", htmlFor: controlId },
              h("input", {
                id: controlId,
                type: "checkbox",
                checked: shown === true,
                disabled,
                onChange: (event) => props.edit(field.field, event.target.checked),
              }),
              shown === true ? "已开启" : "已关闭",
            )
          : h("input", {
              id: controlId,
              className: "dshir-input",
              type: field.kind === "number" ? "number" : "text",
              value: shown,
              spellCheck: false,
              disabled,
              onChange: (event) => props.edit(field.field, event.target.value),
            });

      return h(
        "div",
        { className: "dshir-row" },
        head,
        control,
        field.hint === undefined ? null : h("span", { className: "dshir-hint" }, field.hint),
      );
    }

    /**
     * API Key 一栏：值不经过配置表单（配置里只有引用名），读写都走宿主的
     * credentials Remote 命名空间（ctx.remote.credentials.describe/set/unset），
     * 写进去的 Key 直接落 ~/.dsh/.credentials.yaml，宿主下一次请求就换用新 Key。
     */
    /** 把 Remote 失败结果压成一句人话，供面板显示（成功路径用不到）。 */
    function describeFailure(response) {
      const failure = response && response.error;
      if (!failure) return "宿主未返回结果";
      const code = typeof failure.code === "string" ? failure.code : "";
      const message = typeof failure.message === "string" ? failure.message : "";
      if (message && code) return message + "（" + code + "）";
      if (message) return message;
      if (code) return code;
      try { return JSON.stringify(failure).slice(0, 200); } catch (ignored) { return "未知错误"; }
    }

    function sleep(ms) {
      return new Promise((resolve) => { setTimeout(resolve, ms); });
    }

    /**
     * 给 Remote 调用加超时：客户端 ctx 的命名空间代理在宿主没就绪时可能永不 settle，
     * 那样徽标会永远停在「读取中…」。超时抛错让面板落到可读的失败态。
     */
    function withTimeout(promise, ms, label) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error(label + "超时（" + ms + "ms）"));
        }, ms);
        Promise.resolve(promise).then(
          (value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(value);
          },
          (failure) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(failure);
          },
        );
      });
    }

    function KeySection(props) {
      const { refName, state, draft, busy, message, edit, save, clear, disabled } = props;
      const inputId = "dshir-api-key";
      const badgeClass = state.checked
        ? state.configured
          ? "dshir-badge dshir-badge-on"
          : "dshir-badge dshir-badge-off"
        : "dshir-badge";
      const badgeText = !state.checked ? "读取中…" : state.configured ? "已配置" : "未配置";
      const sourceHint =
        state.configured && state.source ? "（来源：" + state.source + "）" : "";
      const writable = state.writable !== false;

      return h(
        "div",
        { className: "dshir-key" },
        h(
          "div",
          { className: "dshir-key-row" },
          h("label", { className: "dshir-label", htmlFor: inputId }, "API Key"),
          h("span", { className: badgeClass }, badgeText + sourceHint),
        ),
        h("input", {
          id: inputId,
          className: "dshir-input",
          type: "password",
          autoComplete: "off",
          spellCheck: false,
          value: draft,
          disabled: disabled || busy || !writable,
          placeholder: state.configured ? "已保存；要更换就粘贴新的 Key" : "粘贴中转站给的 sk-… 后点「保存 Key」",
          onChange: (event) => edit(event.target.value),
        }),
        h(
          "div",
          { className: "dshir-hint" },
          "保存后写入凭据库的 refs." + refName + "（~/.dsh/.credentials.yaml），下一次绘图请求立即生效，不用重启。",
        ),
        h(
          "div",
          { className: "dshir-key-actions" },
          h(
            "button",
            {
              type: "button",
              className: "dshir-btn dshir-btn-primary",
              disabled: disabled || busy || !writable || String(draft).trim() === "",
              onClick: save,
            },
            busy ? "写入中…" : "保存 Key",
          ),
          h(
            "button",
            {
              type: "button",
              className: "dshir-btn",
              disabled: disabled || busy || !writable || !state.configured,
              onClick: clear,
            },
            "清除 Key",
          ),
          message.kind === "" ? null : h(
            "span",
            { className: "dshir-keymsg" + (message.kind === "error" ? " dshir-status-bad" : " dshir-status-ok") },
            message.text,
          ),
        ),
      );
    }

    function SettingsCard(props) {
      injectStyles();
      const snapshot = react.useSyncExternalStore(props.subscribe, props.getSnapshot, props.getSnapshot);
      const [drafts, setDrafts] = react.useState({});
      const [busy, setBusy] = react.useState(false);
      const [error, setError] = react.useState("");
      const [notice, setNotice] = react.useState("");

      const [keyDraft, setKeyDraft] = react.useState("");
      const [keyBusy, setKeyBusy] = react.useState(false);
      const [keyMessage, setKeyMessage] = react.useState({ kind: "", text: "" });
      const [keyState, setKeyState] = react.useState({ ref: "", checked: false, configured: false, writable: true, source: "" });

      const value = snapshot && typeof snapshot.value === "object" && snapshot.value !== null ? snapshot.value : {};
      const user = snapshot && typeof snapshot.user === "object" && snapshot.user !== null ? snapshot.user : {};
      const keyRef = String(value.credentialRef === undefined ? "DSH_IMAGE_RELAY_KEY" : value.credentialRef || "").trim() || "DSH_IMAGE_RELAY_KEY";

      /** 宿主的 credentials 命名空间；客户端 ctx 是 Proxy，访问未注入的服务会抛，所以全程 try/catch。 */
      const credentialsOf = () => {
        try {
          const ns = props.credentials ? props.credentials() : null;
          return ns && typeof ns.describe === "function" ? ns : null;
        } catch (ignored) {
          return null;
        }
      };

      /**
       * 面板一挂载就去问一次凭据状态。两种失败都要重试：
       * ① remote 命名空间还没注入（客户端插件是惰性注入的，第一次渲染时可能还是 null）；
       * ② Remote 调用本身失败（网关刚连上）。
       */
      const refreshKey = react.useCallback(async (targetRef) => {
        const delays = [0, 150, 450, 1000];
        let failureText = "";
        let namespaceMissing = false;
        for (let attempt = 0; attempt < delays.length; attempt += 1) {
          if (delays[attempt] > 0) await sleep(delays[attempt]);
          const ns = credentialsOf();
          if (!ns) {
            namespaceMissing = true;
            continue;
          }
          namespaceMissing = false;
          try {
            const response = await withTimeout(ns.describe([targetRef]), 5000, "读取凭据状态");
            if (response && response.ok === false) {
              failureText = describeFailure(response);
              continue;
            }
            const view = response && response.value ? response.value[targetRef] : undefined;
            setKeyState({
              ref: targetRef,
              checked: true,
              configured: view ? view.configured === true : false,
              writable: view ? view.writable !== false : true,
              source: view && view.source ? String(view.source) : "",
            });
            return;
          } catch (failure) {
            failureText = errorText(failure);
          }
        }
        setKeyState({ ref: targetRef, checked: true, configured: false, writable: !namespaceMissing, source: "" });
        setKeyMessage({
          kind: "error",
          text: namespaceMissing
            ? "宿主的凭据服务还没就绪，暂时读不到 Key 状态；稍后刷新这个页面再试。"
            : "读取凭据状态失败：" + (failureText || "宿主未返回结果"),
        });
      }, [props.credentials]);

      react.useEffect(() => {
        refreshKey(keyRef);
        // 客户端插件是惰性注入的：命名空间可能在我们挂载之后才到，补两次重试；
        // 另外别处改了这把 Key（手改 .credentials.yaml、另一个设置页）时同步徽标。
        const timers = [
          setTimeout(() => { refreshKey(keyRef); }, 1200),
          setTimeout(() => { refreshKey(keyRef); }, 3500),
        ];
        let off = null;
        try {
          const remote = typeof props.remote === "function" ? props.remote() : null;
          if (remote && typeof remote.$on === "function") {
            off = remote.$on("credentials/reference-updated", (updated) => {
              if (updated === keyRef) refreshKey(keyRef);
            });
          }
        } catch (ignored) {
          off = null;
        }
        return () => {
          for (const timer of timers) clearTimeout(timer);
          if (typeof off === "function") {
            try { off(); } catch (ignored) { /* 取消订阅失败无需处理 */ }
          }
        };
      }, [keyRef, refreshKey]);

      if (props.view === "summary") return SUMMARY;

      const writable = !snapshot || snapshot.writable !== false;
      const disabled = !writable || busy === true;

      const changed = [];
      for (const field of FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(drafts, field.field)) continue;
        const current = formatValue(field, value[field.field]);
        if (formatValue(field, drafts[field.field]) === current && field.kind !== "toggle") continue;
        if (field.kind === "toggle" && drafts[field.field] === current) continue;
        changed.push(field);
      }

      const edit = (name, next) => {
        setNotice("");
        setError("");
        setDrafts(Object.assign({}, drafts, { [name]: next }));
      };

      const resetField = async (name) => {
        const copy = Object.assign({}, drafts);
        delete copy[name];
        setDrafts(copy);
        setBusy(true);
        const ok = await props.unset(name);
        setBusy(false);
        if (ok) setNotice("已恢复为默认值");
        else setError("恢复默认失败，已重新读取当前配置。");
      };

      const save = async () => {
        const ops = [];
        for (const field of changed) {
          const op = parseValue(field, drafts[field.field]);
          if (op === undefined) {
            setError("「" + field.label + "」不是有效数字，请修正后再保存。");
            return;
          }
          ops.push(op);
        }
        if (ops.length === 0) {
          setDrafts({});
          return;
        }
        setBusy(true);
        setError("");
        setNotice("");
        const ok = await props.setMany(ops);
        setBusy(false);
        if (ok) {
          setDrafts({});
          setNotice("已保存，配置立即生效。");
        } else {
          setError("保存失败：请求可能被拒绝或与其它修改冲突，已重新读取当前配置。");
        }
      };

      const saveKey = async () => {
        const literal = String(keyDraft).trim();
        if (literal === "") return;
        const ns = credentialsOf();
        if (!ns) {
          setKeyMessage({ kind: "error", text: "当前宿主没有开放凭据服务，无法在面板里写 Key。" });
          return;
        }
        setKeyBusy(true);
        setKeyMessage({ kind: "", text: "" });
        try {
          const response = await withTimeout(ns.set(keyRef, literal), 8000, "写入凭据");
          if (response && response.ok === false) throw new Error(errorText(response.error || "宿主拒绝了写入"));
          setKeyDraft("");
          setKeyMessage({ kind: "ok", text: "已写入凭据库，下一次绘图请求立即生效。" });
          await refreshKey(keyRef);
        } catch (failure) {
          setKeyMessage({ kind: "error", text: "保存失败：" + errorText(failure) });
        } finally {
          setKeyBusy(false);
        }
      };

      const clearKey = async () => {
        const ns = credentialsOf();
        if (!ns) return;
        setKeyBusy(true);
        setKeyMessage({ kind: "", text: "" });
        try {
          const response = await withTimeout(ns.unset(keyRef), 8000, "删除凭据");
          if (response && response.ok === false) throw new Error(errorText(response.error || "宿主拒绝了删除"));
          setKeyMessage({ kind: "ok", text: "已从凭据库删除。" });
          await refreshKey(keyRef);
        } catch (failure) {
          setKeyMessage({ kind: "error", text: "清除失败：" + errorText(failure) });
        } finally {
          setKeyBusy(false);
        }
      };

      const status = !writable
        ? h("span", { className: "dshir-status dshir-status-bad" }, "当前连接不允许写入配置。")
        : error !== ""
          ? h("span", { className: "dshir-status dshir-status-bad" }, error)
          : notice !== ""
            ? h("span", { className: "dshir-status dshir-status-ok" }, notice)
            : h("span", { className: "dshir-status" }, "改动保存后立即生效（端口除外）。");

      return h(
        "div",
        { className: "dshir-form" },
        h(
          "p",
          { className: "dshir-intro" },
          "API Key 用上面的输入框直接保存（写入凭据库，不进配置文件）；下面 7 项是兼容层的行为配置。",
        ),
        h(KeySection, {
          refName: keyRef,
          state: keyState,
          draft: keyDraft,
          busy: keyBusy,
          message: keyMessage,
          edit: (next) => { setKeyMessage({ kind: "", text: "" }); setKeyDraft(next); },
          save: saveKey,
          clear: clearKey,
          disabled: busy,
        }),
        ...FIELDS.map((field) =>
          h(Row, {
            key: field.field,
            field,
            value: formatValue(field, value[field.field]),
            draft: drafts[field.field],
            dirty: changed.some((item) => item.field === field.field),
            overridden: Object.prototype.hasOwnProperty.call(user, field.field),
            disabled,
            edit,
            reset: resetField,
          }),
        ),
        h(
          "div",
          { className: "dshir-foot" },
          h("button", { type: "button", className: "dshir-save", disabled: disabled || changed.length === 0, onClick: save }, busy ? "保存中…" : "保存"),
          status,
        ),
      );
    }

    /**
     * 客户端插件声明。`remote.credentials` 必须写进静态 inject：内置的
     * dsh-client-ui-settings-web-search 也是这么声明的，缺了它命名空间的
     * Remote 调用会挂住不返回（面板徽标永远停在「读取中…」）。
     */
    const inject = ["slots", "remote", "remote.credentials"];

    function apply(ctx) {
      /**
       * 宿主的 credentials 命名空间：写 Key 走它，值直接落 ~/.dsh/.credentials.yaml。
       * 客户端 ctx 也是 Proxy，访问未注入的服务会抛异常，所以先做一次惰性注入，
       * 再留一条 ctx.get("remote") 的兜底；两者都拿不到时面板降级成只读。
       */
      let injected = null;
      try {
        ctx.inject(["remote.credentials"], (withCredentials) => {
          try {
            const namespace = withCredentials.remote.credentials;
            injected = namespace && typeof namespace.describe === "function" ? namespace : null;
          } catch (ignored) {
            injected = null;
          }
        });
      } catch (ignored) {
        injected = null;
      }

      /** remote 本身（用于订阅 credentials/reference-updated 事件）；拿不到时返回 null。 */
      const remote = () => {
        try {
          return typeof ctx.get === "function" ? ctx.get("remote") : null;
        } catch (ignored) {
          return null;
        }
      };

      const credentials = () => {
        if (injected) return injected;
        const candidates = [
          () => ctx.remote.credentials,
          () => (typeof ctx.get === "function" ? ctx.get("remote") : null)?.credentials,
          () => (typeof ctx.get === "function" ? ctx.get("remote.credentials") : null),
        ];
        for (const read of candidates) {
          try {
            const namespace = read();
            if (namespace && typeof namespace.describe === "function") {
              injected = namespace;
              return namespace;
            }
          } catch (ignored) {
            /* ctx 是 Proxy：未注入的服务访问会抛，继续试下一个来源 */
          }
        }
        return null;
      };

      ctx.inject(["configForms"], (withForms) => {
        withForms.effect(() => {
          const controller = withForms.configForms.get(ENTRY_ID);
          const bound = {
            subscribe: (listener) => controller.subscribe(listener),
            getSnapshot: () => controller.getSnapshot(),
            setMany: (ops) => controller.mutate(ops),
            unset: (field) => controller.unset(field),
            set: (field, next) => controller.set(field, next),
            credentials,
            remote,
          };
          return withForms.configForms.whileServed([ENTRY_ID], () =>
            withForms.slots.inject("plugins.item", () =>
              withForms.slots.register(
                {
                  name: "plugins.item",
                  id: ENTRY_ID,
                  order: 60,
                  label: () => "绘图兼容层",
                  inject: () => bound,
                },
                SettingsCard,
              ),
            ),
          );
        }, "image-relay: settings card");
      });
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
