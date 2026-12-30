import type { CommentEventType as NotificationType } from './commentNotification.ts';

const messages: Record<string, Record<NotificationType, (actor: string, group: string) => string>> = {
  en: {
    mention: (actor) => `@${actor} mentioned you in a comment.`,
    reply: (actor) => `@${actor} replied to your comment.`,
    like: (actor) => `${actor} liked your post.`,
    comment: (actor) => `${actor} commented on your post.`,
    follow: (actor) => `@${actor} followed you.`,
    group_invite: (actor, group) => `@${actor} invited you to join ${group}.`,
  },
  es: {
    mention: (actor) => `@${actor} te ha mencionado en un comentario.`,
    reply: (actor) => `@${actor} ha respondido a tu comentario.`,
    like: (actor) => `A ${actor} le ha gustado tu post.`,
    comment: (actor) => `${actor} ha comentado tu post.`,
    follow: (actor) => `@${actor} te ha seguido.`,
    group_invite: (actor, group) => `@${actor} te ha invitado al grupo ${group}.`,
  },
  th: {
    mention: (actor) => `@${actor} กล่าวถึงคุณในความคิดเห็น`,
    reply: (actor) => `@${actor} ตอบกลับความคิดเห็นของคุณ`,
    like: (actor) => `${actor} ถูกใจโพสต์ของคุณ`,
    comment: (actor) => `${actor} แสดงความคิดเห็นในโพสต์ของคุณ`,
    follow: (actor) => `@${actor} ติดตามคุณ`,
    group_invite: (actor, group) => `@${actor} เชิญคุณเข้าร่วม ${group}`,
  },
  fr: {
    mention: (actor) => `@${actor} vous a mentionné dans un commentaire.`,
    reply: (actor) => `@${actor} a répondu à votre commentaire.`,
    like: (actor) => `${actor} a aimé votre publication.`,
    comment: (actor) => `${actor} a commenté votre publication.`,
    follow: (actor) => `@${actor} vous suit.`,
    group_invite: (actor, group) => `@${actor} vous a invité à rejoindre ${group}.`,
  },
  it: {
    mention: (actor) => `@${actor} ti ha menzionato in un commento.`,
    reply: (actor) => `@${actor} ha risposto al tuo commento.`,
    like: (actor) => `${actor} ha messo Mi piace al tuo post.`,
    comment: (actor) => `${actor} ha commentato il tuo post.`,
    follow: (actor) => `@${actor} ha iniziato a seguirti.`,
    group_invite: (actor, group) => `@${actor} ti ha invitato a unirti a ${group}.`,
  },
  de: {
    mention: (actor) => `@${actor} hat dich in einem Kommentar erwähnt.`,
    reply: (actor) => `@${actor} hat auf deinen Kommentar geantwortet.`,
    like: (actor) => `${actor} gefällt dein Beitrag.`,
    comment: (actor) => `${actor} hat deinen Beitrag kommentiert.`,
    follow: (actor) => `@${actor} folgt dir jetzt.`,
    group_invite: (actor, group) => `@${actor} hat dich zu ${group} eingeladen.`,
  },
  ja: {
    mention: (actor) => `@${actor} さんがコメントであなたにメンションしました。`,
    reply: (actor) => `@${actor} さんがあなたのコメントに返信しました。`,
    like: (actor) => `${actor}さんがあなたの投稿に「いいね」しました。`,
    comment: (actor) => `${actor}さんがあなたの投稿にコメントしました。`,
    follow: (actor) => `@${actor}さんがあなたをフォローしました。`,
    group_invite: (actor, group) => `@${actor}さんが${group}に招待しました。`,
  },
};

const fallbackNames: Record<string, [string, string]> = {
  en: ['Someone', 'your group'], es: ['Alguien', 'tu grupo'],
  de: ['Jemand', 'deiner Gruppe'], fr: ['Quelqu’un', 'votre groupe'],
  it: ['Qualcuno', 'il tuo gruppo'], th: ['มีคน', 'กลุ่มของคุณ'], ja: ['誰か', 'グループ'],
};

export const localizedNotificationBody = (language: string | null | undefined, type: NotificationType, actor?: string | null, group?: string | null) => {
  const locale = language && Object.hasOwn(messages, language) ? language : 'en';
  const [fallbackActor, fallbackGroup] = fallbackNames[locale];
  return messages[locale][type](actor || fallbackActor, group || fallbackGroup);
};
