import { useState, useEffect } from 'react'
import { useStore } from '../store'
import styles from './SocialLoginPage.module.css'

// 서버가 OAuth 핸드셰이크 전체를 소유(redirect-callback). 이 페이지는 '개시'만 한다:
// state 발급 → 브라우저를 provider 개시 URL 로 이동 → 실 로그인 → 서버가 복귀 주소
// (oauth-result.html)로 redirect.
//
// 콜백은 세션을 발급하지 않는다 — pId·oauthAccessToken·isAlreadySignUp 만 넘어오고,
// 착지 페이지가 sign-in-social 을 호출해 토큰을 만든다. 그래서 가입 정보(푸시토큰·앱버전·
// 약관)는 state 가 아니라 아래 SIGNUP_KEY 로 넘겨 착지 페이지가 집어 쓰게 한다.
//
// flow-tester 는 dev API 도메인(/flow-tester)에서 서빙 → origin 이 곧 API 호스트(same-origin).
const API = typeof window !== 'undefined' ? window.location.origin : ''
const V5 = '/api/v5/app'
// OAuth 라우트는 oauth 가 첫 세그먼트다(/oauth/api/v5/app/...). 앱 API(/api/v5/app/...)와 다르다.
const OAUTH = `/oauth${V5}`
// 착지 페이지가 sign-in-social 에 실을 가입 정보를 넘기는 자리(같은 origin).
const SIGNUP_KEY = 'ft:socialSignUp'
const PROVIDERS = ['kakao', 'naver', 'google', 'apple']

async function post(path, body, token) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'ko',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body || {}),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

// OAuth 는 새 창(팝업)에서 진행한다. 같은 탭 이동이면 flow-tester SPA 가 언로드되고,
// 복귀 시 bfcache 옛 스냅샷(옛 토큰)이 새 토큰을 덮어쓰는 경합이 생김. 새 창이면 메인 탭은
// 그대로 살아있어, oauth-result.html 이 남긴 ft:pendingToken 을 storage 이벤트로 즉시 반영한다.
// 팝업 차단 회피: 클릭 제스처 시점에 동기로 빈 창을 열고, async 완료 후 URL 을 주입한다.
function openOAuthPopup() {
  return window.open('about:blank', '_blank', 'width=520,height=760')
}
function launch(provider, state, win) {
  const url = `${API}${OAUTH}/providers/${provider}?state=${encodeURIComponent(state)}`
  if (win && !win.closed) win.location.href = url
  else window.open(url, '_blank') // 팝업이 차단된 경우 폴백(차단되면 사용자가 허용해야 함)
}

export default function SocialLoginPage() {
  const [pushToken, setPushToken] = useState('flow-tester')
  // 구 회원 이관 티켓. 비워 두면 평소의 신규가입이다.
  // 발급: 경로 A 는 '이관 — 구서버 토큰으로 티켓 발급' 플로우, 경로 B(본인확인)는
  // /flow-tester/pass-test.html (표준창은 브라우저 플로우라 여기서 못 태운다).
  const [migrationTicket, setMigrationTicket] = useState('')
  const [appVersion, setAppVersion] = useState('1.0.0')
  const [agreeAll, setAgreeAll] = useState(true)
  // 연동/탈퇴/해제용 accessToken. 소셜 로그인 브릿지가 module auth 에 반영한 토큰을 자동 프리필(원문, Bearer 제외).
  const appliedToken = useStore(s => {
    for (const m of s.modules) {
      const a = (m.auths || []).find(x => x.key === 'Authorization' && x.val)
      if (a) return String(a.val).replace(/^Bearer\s+/i, '')
    }
    return ''
  })
  const [token, setToken] = useState(appliedToken)
  // 최신 적용 토큰을 따라간다. (이전엔 t||appliedToken 이라 한 번 차면 새 토큰으로 갱신되지 않았음)
  useEffect(() => { if (appliedToken) setToken(appliedToken) }, [appliedToken])
  const clearAuthToken = useStore((s) => s.clearAuthToken)
  function handleClearToken() {
    const n = clearAuthToken()
    setToken('')
    push(n ? `저장된 accessToken 삭제됨 — 모든 플로우에서 제거(모듈 ${n}개)` : '삭제할 accessToken 없음')
  }
  const [reason, setReason] = useState('NO_LONGER_NEED_DIGITAL_KEY')
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState([])
  const push = (m) => setLog((l) => [{ t: new Date().toLocaleTimeString(), m }, ...l])

  // 1) 가입/로그인 (public) — 최초=가입(회원번호 발급), 재호출=로그인
  async function authStart(provider) {
    setBusy(true)
    const win = openOAuthPopup() // 클릭 제스처 내 동기 오픈(팝업 차단 회피)
    try {
      let agreementIds = []
      if (agreeAll) {
        const terms = await fetch(`${API}${V5}/terms`, { headers: { 'Accept-Language': 'ko' } })
          .then((r) => r.json())
          .catch(() => ({}))
        agreementIds = (terms.rows || []).map((t) => t._id).filter(Boolean)
        push(`약관 ${agreementIds.length}건 동의`)
      }
      // state 는 mode/nonce/iat 만 담는다. 가입 정보는 착지 페이지가 쓰도록 남긴다.
      try {
        localStorage.setItem(SIGNUP_KEY, JSON.stringify({
          pushToken, appVersion, agreementIds,
          // 빈 문자열을 실으면 서버가 '죽은 티켓' 으로 보고 가입을 막는다 — 없으면 아예 뺀다.
          ...(migrationTicket.trim() ? { migrationTicket: migrationTicket.trim() } : {}),
        }))
      } catch { /* 사파리 프라이빗 등 — 착지 페이지가 기본값으로 진행한다 */ }
      const r = await post(`${OAUTH}/state/auth`)
      const state = r.json?.row?.state
      if (r.status !== 200 || !state) {
        win?.close()
        return push(`state/auth 오류 ${r.status}: ${r.json?.message || 'OAUTH_STATE_SECRET 미설정?'}`)
      }
      push(`${provider} 개시 → 새 창에서 실 로그인 후 oauth-result.html 착지(토큰 자동 반영)`)
      launch(provider, state, win)
    } finally {
      setBusy(false)
    }
  }

  // 2/3) 연동(link)·탈퇴(withdraw) — Bearer 필요. 콜백에서 재-OAuth 본인확인 후 처리.
  async function sessionStart(provider, mode) {
    if (!token) return push('accessToken 필요 — 먼저 가입/로그인 후 착지 페이지에서 복사')
    // 탈퇴는 계정 완전 삭제(하드 딜리트) → 오클릭 방지 confirm 게이트
    if (mode === 'withdraw' && !window.confirm(`⚠️ 회원 탈퇴\n\n${provider.toUpperCase()} 본인확인 후 계정·차량·키셰어가 완전 삭제됩니다. 되돌릴 수 없어요.\n\n정말 진행할까요? (연동만 끊으려면 취소 → '4. 연동 해제' 사용)`)) return
    setBusy(true)
    const win = openOAuthPopup() // 클릭 제스처 내 동기 오픈(팝업 차단 회피)
    try {
      const body = mode === 'withdraw' ? { mode, reason } : { mode }
      const r = await post(`${OAUTH}/state/session`, body, token)
      const state = r.json?.row?.state
      if (r.status !== 200 || !state) {
        win?.close()
        return push(`state/session(${mode}) 오류 ${r.status}: ${r.json?.message || ''}`)
      }
      push(`${mode} 개시(${provider}) → 새 창에서 실 로그인 후 착지 (linked/withdrawn)`)
      launch(provider, state, win)
    } finally {
      setBusy(false)
    }
  }

  // 4) 연동 해제 (Bearer, redirect 없음 — 인라인 결과)
  async function unlink(provider) {
    if (!token) return push('accessToken 필요')
    setBusy(true)
    try {
      const r = await post(`${V5}/customer/me/accounts/${provider}/unlink`, {}, token)
      push(r.status === 200 ? `${provider} 연동 해제 성공 ✅` : `연동 해제 오류 ${r.status}: ${r.json?.message || ''}`)
    } finally {
      setBusy(false)
    }
  }

  const snsBtns = (onClick, danger) =>
    PROVIDERS.map((p) => (
      <button key={p} className={`${styles.sns} ${danger ? styles.danger : styles[p]}`} disabled={busy} onClick={() => onClick(p)}>
        {danger ? `${p.toUpperCase()} 탈퇴` : p.toUpperCase()}
      </button>
    ))

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>소셜 로그인 테스트 (실 OAuth)</h1>
      <p className={styles.desc}>
        서버가 OAuth 핸드셰이크를 소유합니다. 버튼 → state 발급 → 실 provider 로그인 → 결과는 <b>oauth-result.html</b> 에 착지.
        연동/탈퇴/해제는 착지 페이지에서 받은 accessToken 을 아래에 붙여넣고 사용하세요.
      </p>

      <section className={styles.card}>
        <div className={styles.step}>1. 가입 / 로그인 (최초=가입, 재호출=로그인)</div>
        <div className={styles.row}>
          <input className={styles.in} value={pushToken} onChange={(e) => setPushToken(e.target.value)} placeholder="pushToken" />
          <input className={styles.in} value={appVersion} onChange={(e) => setAppVersion(e.target.value)} placeholder="appVersion" style={{ maxWidth: 120 }} />
        </div>
        <label className={styles.row} style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={agreeAll} onChange={(e) => setAgreeAll(e.target.checked)} />
          <span style={{ fontSize: 13 }}>약관 전체 동의 (GET /terms 전체 _id)</span>
        </label>
        <div className={styles.row}>
          <input
            className={styles.in}
            value={migrationTicket}
            onChange={(e) => setMigrationTicket(e.target.value)}
            placeholder="migrationTicket (구 회원 이관 — 비우면 평소 신규가입)"
          />
        </div>
        <p style={{ fontSize: 12, color: 'var(--text2, #8a8398)', margin: '6px 0 0', lineHeight: 1.6 }}>
          티켓 발급 — 경로 A: <b>이관 — 구서버 토큰으로 티켓 발급</b> 플로우 /
          경로 B(본인확인): <a href="/flow-tester/pass-test.html" target="_blank" rel="noreferrer">pass-test.html</a><br />
          착지 페이지에서 <code>customer._id</code> 가 구서버 <code>_id</code> 와 같고 <b>로그인</b> 배지면 승계된 것입니다.
        </p>
        <div className={styles.btnRow} style={{ marginTop: 12 }}>{snsBtns(authStart)}</div>
      </section>

      <section className={styles.card}>
        <div className={styles.step}>accessToken (연동/탈퇴/해제용 — 착지 페이지에서 복사)</div>
        <div className={styles.row}>
          <input className={styles.in} value={token} onChange={(e) => setToken(e.target.value)} placeholder="Bearer 없이 accessToken 원문" />
          <button
            type="button"
            disabled={busy}
            onClick={handleClearToken}
            style={{ padding: '0 14px', borderRadius: 8, border: '1px solid var(--border, #d9d2f7)', background: 'transparent', color: 'var(--text2, #8a8398)', cursor: 'pointer', fontSize: 13, whiteSpace: 'nowrap' }}
          >토큰 삭제</button>
        </div>
        <div className={styles.mono}>* 저장된 전역 Authorization 을 비웁니다(모든 플로우에서 제거). 재로그인하면 새 토큰이 자동 반영됩니다.</div>
      </section>

      <section className={styles.card}>
        <div className={styles.step}>2. 계정 연동 (link — 로그인 상태에서 다른 provider 연결)</div>
        <div className={styles.btnRow}>{snsBtns((p) => sessionStart(p, 'link'))}</div>
      </section>

      <section className={styles.card}>
        <div className={styles.step}>⚠️ 3. 회원 탈퇴 (withdraw — 계정 완전 삭제, 되돌릴 수 없음)</div>
        <div className={styles.row}>
          <input className={styles.in} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="탈퇴 사유(reason)" />
        </div>
        <div className={styles.btnRow} style={{ marginTop: 10 }}>{snsBtns((p) => sessionStart(p, 'withdraw'), true)}</div>
        <div className={styles.mono}>* 연동만 끊으려면 아래 &apos;4. 연동 해제&apos; 사용. 이 버튼은 회원 자체를 삭제합니다.</div>
      </section>

      <section className={styles.card}>
        <div className={styles.step}>4. 연동 해제 (unlink — OAuth 없이 즉시)</div>
        <div className={styles.btnRow}>{snsBtns(unlink)}</div>
        <div className={styles.mono}>* 계정이 1개뿐이면 최소 1개 유지 규칙으로 해제 불가</div>
      </section>

      <section className={styles.card}>
        <div className={styles.step}>로그</div>
        <div className={styles.logbox}>
          {log.map((l, i) => (
            <div key={i} className={styles.logline}>
              <span>{l.t}</span>
              {l.m}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
