/**
 * Browser half of the Lark profiles bundle: a Settings page that lists the
 * lark-cli profiles and lets the user choose the default one.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-lark-profiles',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Shared Host API channel. */
    const CHANNEL = '/api';
    /** Endpoint prefix below the channel; host.js registers the matching routes. */
    const ENDPOINTS = 'lark-profiles';
    /** Dictionary namespace and settings section id owned by this plugin. */
    const NS = 'larkProfiles';
    const SECTION = 'lark-profiles';

    const en = {
      nav: 'Lark profiles',
      intro: 'Profiles configured in lark-cli on this machine. The default one is used whenever lark-cli runs without --profile, in every harness and terminal.',
      listLabel: 'Profiles',
      refresh: 'Refresh',
      isDefault: 'Default',
      isDefaultFor: '{name} is the default profile',
      setDefault: 'Set as default',
      setDefaultFor: 'Set {name} as the default profile',
      brandLark: 'Lark',
      brandFeishu: 'Feishu',
      signedIn: 'Signed in',
      signedInAs: 'Signed in as {name}',
      expired: 'Sign-in expired. Sign in again with "lark-cli --profile {profile} auth login".',
      appOnly: 'App only, no user signed in',
      signedOut: 'Not signed in',
      unknown: 'Sign-in state unavailable',
      loading: 'Loading profiles…',
      empty: 'No profiles yet. Add one with "lark-cli profile add", then refresh.',
      switching: 'Switching the default to {name}…',
      switched: 'The default profile is now {name}.',
      loadFailed: 'Could not load profiles: {message}',
      switchFailed: 'Could not change the default: {message}',
      cliMissing: 'lark-cli was not found. Install it, or set LARK_CLI_BIN to its location, then refresh.',
      profileGone: 'That profile no longer exists. Refresh the list and try again.',
      note: 'Commands that pass --profile explicitly are not affected.',
    };

    const zh = {
      nav: 'Lark Profile',
      intro: '本机 lark-cli 中已配置的 profile。未指定 --profile 时，所有 Harness 和终端中的 lark-cli 都会使用默认 profile。',
      listLabel: 'Profile 列表',
      refresh: '刷新',
      isDefault: '默认',
      isDefaultFor: '{name} 是默认 profile',
      setDefault: '设为默认',
      setDefaultFor: '将 {name} 设为默认 profile',
      brandLark: 'Lark',
      brandFeishu: '飞书',
      signedIn: '已登录',
      signedInAs: '已登录：{name}',
      expired: '登录已过期。请运行 "lark-cli --profile {profile} auth login" 重新登录。',
      appOnly: '仅应用身份，未登录用户',
      signedOut: '未登录',
      unknown: '无法获取登录状态',
      loading: '正在加载 profile…',
      empty: '还没有 profile。请先用 "lark-cli profile add" 添加，然后刷新。',
      switching: '正在将默认 profile 切换为 {name}…',
      switched: '默认 profile 已切换为 {name}。',
      loadFailed: '无法加载 profile：{message}',
      switchFailed: '无法更改默认 profile：{message}',
      cliMissing: '未找到 lark-cli。请先安装，或将 LARK_CLI_BIN 设为其路径，然后刷新。',
      profileGone: '该 profile 已不存在。请刷新列表后重试。',
      note: '显式传入 --profile 的命令不受影响。',
    };

    // Component-local styles; every color is a host theme token.
    const CSS = `
.lkp-section { display: flex; flex-direction: column; gap: 16px; padding: 8px 0; font-size: 13px; line-height: 22px; color: var(--dsw-alias-label-primary); }
.lkp-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.lkp-intro { margin: 0; color: var(--dsw-alias-label-secondary); }
.lkp-card { margin: 0; padding: 0; list-style: none; border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2)); border-radius: var(--dsw-radius-xl); background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-card-fill)); overflow: hidden; }
.lkp-message { margin: 0; padding: 12px 16px; color: var(--dsw-alias-label-tertiary); }
.lkp-row { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 8px 16px; box-sizing: border-box; }
.lkp-row + .lkp-row { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.lkp-main { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.lkp-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.lkp-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; }
.lkp-tag { flex: none; padding: 0 6px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-xs); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.lkp-meta { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
.lkp-meta-warn { color: var(--dsw-alias-state-warn-label); }
.lkp-appid { font-family: var(--ds-font-family-code); }
.lkp-button { flex: none; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; height: 28px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md); font: inherit; color: var(--dsw-alias-label-primary); background: transparent; white-space: nowrap; cursor: pointer; }
.lkp-button[aria-disabled='true'] { color: var(--dsw-alias-label-dimmed); cursor: default; }
.lkp-button[aria-pressed='true'] { color: var(--dsw-alias-state-business-primary); border-color: currentColor; cursor: default; }
@media (hover: hover) { .lkp-button:not([aria-disabled='true']):not([aria-pressed='true']):hover { background: var(--dsw-alias-interactive-bg-hover); } }
.lkp-button:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
.lkp-note { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.lkp-alert { margin: 0; color: var(--dsw-alias-state-error-primary); }
.lkp-status { margin: 0; color: var(--dsw-alias-label-secondary); }
`;

    /** Navigation glyph: an identity card, drawn in the row's own color. */
    function NavIcon({ size }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
      h('rect', { x: 1.6, y: 3.1, width: 12.8, height: 9.8, rx: 2 }),
      h('circle', { cx: 5.6, cy: 7, r: 1.4 }),
      h('path', { d: 'M3.6 10.6c.4-1 1.1-1.5 2-1.5s1.6.5 2 1.5M9.8 6.6h2.6M9.8 9.2h2.6' }));
    }

    function accountLine(profile, t) {
      if (profile.user === 'signed-in') {
        return { text: profile.userName ? t('signedInAs', { name: profile.userName }) : t('signedIn'), warn: false };
      }
      if (profile.user === 'expired') return { text: t('expired', { profile: profile.name }), warn: true };
      if (profile.user === 'unknown') return { text: t('unknown'), warn: true };
      return { text: profile.bot ? t('appOnly') : t('signedOut'), warn: false };
    }

    /** Failure copy: known Host codes get actionable text, anything else shows lark-cli's own message. */
    function failureText(failure, template, t) {
      if (failure.code === 'lark-profiles/cli-missing') return t('cliMissing');
      if (failure.code === 'lark-profiles/unknown-profile') return t('profileGone');
      return t(template, { message: failure.message });
    }

    function ProfilesSection(props) {
      const { t, refresh, choose } = props;
      const state = props.useProfiles(snapshot => snapshot);
      React.useEffect(() => { refresh(); }, [refresh]);

      const busy = state.loading || state.pending !== null;
      const profiles = state.profiles;

      let body = null;
      if (profiles.length > 0) {
        body = h('ul', { className: 'lkp-card', 'aria-label': t('listLabel') },
          profiles.map((profile) => {
            const account = accountLine(profile, t);
            // One button per row for the whole lifetime of the row, so focus survives a switch.
            const button = profile.active
              ? h('button', {
                type: 'button', className: 'lkp-button', 'aria-pressed': true,
                'aria-label': t('isDefaultFor', { name: profile.name }),
              }, t('isDefault'))
              : h('button', {
                type: 'button', className: 'lkp-button', 'aria-pressed': false, 'aria-disabled': busy,
                'aria-label': t('setDefaultFor', { name: profile.name }),
                onClick: () => { choose(profile.name); },
              }, t('setDefault'));
            return h('li', { key: profile.name, className: 'lkp-row' },
              h('span', { className: 'lkp-main' },
                h('span', { className: 'lkp-title' },
                  h('span', { className: 'lkp-name', title: profile.name }, profile.name),
                  h('span', { className: 'lkp-tag' }, profile.brand === 'lark' ? t('brandLark') : t('brandFeishu'))),
                h('span', { className: 'lkp-meta' + (account.warn ? ' lkp-meta-warn' : '') },
                  h('span', { className: 'lkp-appid' }, profile.appId), ' · ', account.text)),
              button);
          }));
      } else if (state.loadError === null) {
        body = h('div', { className: 'lkp-card' },
          h('p', { className: 'lkp-message' }, state.loaded ? t('empty') : t('loading')));
      }

      let status = '';
      if (state.pending !== null) status = t('switching', { name: state.pending });
      else if (state.switched !== null) status = t('switched', { name: state.switched });

      return h('div', { className: 'lkp-section' },
        h('style', null, CSS),
        h('div', { className: 'lkp-head' },
          h('p', { className: 'lkp-intro' }, t('intro')),
          h('button', { type: 'button', className: 'lkp-button', 'aria-disabled': busy, onClick: refresh }, t('refresh'))),
        body,
        profiles.length > 0 ? h('p', { className: 'lkp-note' }, t('note')) : null,
        state.loadError !== null
          ? h('p', { className: 'lkp-alert', role: 'alert' }, failureText(state.loadError, 'loadFailed', t))
          : null,
        state.switchError !== null
          ? h('p', { className: 'lkp-alert', role: 'alert' }, failureText(state.switchError, 'switchFailed', t))
          : null,
        // Always mounted so assistive technology announces the text when it appears.
        h('p', { className: 'lkp-status', role: 'status', 'aria-live': 'polite' }, status));
    }

    return {
      inject: ['slots', 'locale', 'connection'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'lark-profiles: dictionaries');
        const t = ctx.locale.bind(NS);

        // One observable snapshot for the page; the identity changes only when the value does.
        let snapshot = { profiles: [], loaded: false, loading: false, pending: null, loadError: null, switchError: null, switched: null };
        const listeners = new Set();
        const source = {
          getSnapshot: () => snapshot,
          subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        };
        const publish = (patch) => {
          snapshot = { ...snapshot, ...patch };
          for (const listener of [...listeners]) listener();
        };

        const lifetime = new AbortController();
        ctx.effect(() => () => { lifetime.abort(); }, 'lark-profiles: in-flight calls');

        /** Call one Host endpoint; a transport failure reads as an ordinary failure. */
        const call = async (endpoint, payload) => {
          try {
            const result = await ctx.connection.rpc.call(CHANNEL, `${ENDPOINTS}/${endpoint}`, payload, lifetime.signal);
            if (result.ok) return { ok: true, profiles: result.value.profiles };
            return { ok: false, failure: { code: result.error.code, message: result.error.message } };
          } catch (error) {
            return { ok: false, failure: { code: 'transport', message: error instanceof Error ? error.message : String(error) } };
          }
        };

        // Both actions ignore calls made while another is running; the buttons only look disabled.
        const refresh = async () => {
          if (snapshot.loading || snapshot.pending !== null) return;
          publish({ loading: true, loadError: null, switchError: null, switched: null });
          const result = await call('list', {});
          if (lifetime.signal.aborted) return;
          publish(result.ok
            ? { loading: false, loaded: true, profiles: result.profiles }
            : { loading: false, loadError: result.failure });
        };

        const choose = async (name) => {
          if (snapshot.loading || snapshot.pending !== null) return;
          publish({ pending: name, loadError: null, switchError: null, switched: null });
          const result = await call('use', { name });
          if (lifetime.signal.aborted) return;
          publish(result.ok
            ? { pending: null, profiles: result.profiles, switched: name }
            : { pending: null, switchError: result.failure });
        };

        const face = { refresh, choose, hooks: { profiles: source } };

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: SECTION, order: 900, label: () => t('nav'), locale: NS, inject: () => face,
        }, ProfilesSection));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: SECTION,
        }, NavIcon));
      },
    };
  },
});
