// 로그인·초대 메일. RESEND_API_KEY 가 없으면 보내지 않고, 개발 모드(DEV=1)에서만 링크를 돌려준다.
export async function sendMail(env, { to, subject, text }) {
  if (!env.RESEND_API_KEY) return { sent: false, reason: 'no-mail-key' };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM || 'Gage <login@example.com>', to: [to], subject, text }),
  });
  return { sent: r.ok, reason: r.ok ? '' : `resend-${r.status}` };
}

export function loginMail(link, shopName) {
  return {
    subject: shopName ? `${shopName} 대시보드에 들어가기` : '대시보드에 들어가기',
    text: `아래 링크를 누르면 바로 들어가요. 15분 동안 한 번만 쓸 수 있어요.\n\n${link}\n\n직접 요청하지 않았다면 이 메일은 무시하세요.`,
  };
}
