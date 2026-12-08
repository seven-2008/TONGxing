-- ============================================================================
-- 文件：docs/sql/01-tx_friend_join_by_invite.sql
-- 角色：数据库（新增第 8 个 SECURITY DEFINER 安全函数）
-- 应用：wbapp_RRZOiUBMETpjbrHojU26BA（同行旅行助手小程序）
-- 日期：2026-12-08
-- 执行：WorkBuddy 数据库工具 mode=migrate，单条语句（本文件即一条 CREATE 语句）
--       多行 SQL 须用 sqlBase64 传参，避免手抄导致符号损伤。
-- ============================================================================
-- 背景与边界
--   微信官方不向普通小程序开放好友关系链（通讯录 / 好友列表）接口，因此无法
--   读取「我的微信好友」并批量自动加为好友。本函数不依赖任何微信关系链数据，
--   只处理一次用户主动行为：微信好友点开我分享的邀请卡片。
--
-- 目标
--   把原来「输入同行号 -> 发送申请 -> 对方点同意」的三步链路，压缩成一次 RPC：
--   点开卡片的人确认后，双方立即在云端建立双向好友关系，分享者无需二次确认。
--
-- 设计要点
--   1. 原子化：建档、清理残留申请、写入好友关系在一个事务内完成。
--   2. 幂等：已是好友或重复调用均不产生重复记录，直接返回提示。
--   3. 安全：校验邀请人已建档（防止伪造不存在的同行号）、禁止自己加自己；
--      SECURITY DEFINER + search_path 固定 public，与既有 7 个 tx_* 函数一致。
--   4. 规范化：好友对按字典序 LEAST/GREATEST 存储，与 tx_friend_respond /
--      tx_friend_remove 的语义保持一致，避免 (A,B) 与 (B,A) 重复。
--   5. 权限：沿用既有 GRANT EXECUTE ON ALL FUNCTIONS 给 authenticated, anon。
--
-- 参数
--   p_me_code      点开邀请卡片的人（本机同行号 XXXX-XXXX）
--   p_me_name      其昵称，仅首次建档时使用
--   p_inviter_code 分享者同行号（来自分享卡片 query 的 invite 参数）
-- 返回
--   text 提示语，小程序直接 toast 展示
--
-- 冒烟验证（执行完本文件后，用 mode=write 分两次调用，勿与建函数写在同一条）
--   SELECT public.tx_friend_join_by_invite('TEST-AAAA','测试甲','TEST-BBBB');
--   SELECT public.tx_friend_list('TEST-AAAA');
--   清理：DELETE FROM tx_friendships WHERE a_code LIKE 'TEST-%';
--         DELETE FROM tx_requests   WHERE from_code LIKE 'TEST-%' OR to_code LIKE 'TEST-%';
--         DELETE FROM tx_profiles   WHERE code LIKE 'TEST-%';
-- ============================================================================

CREATE OR REPLACE FUNCTION public.tx_friend_join_by_invite(
    p_me_code      text,
    p_me_name      text,
    p_inviter_code text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_me      TEXT := upper(btrim(p_me_code));
  v_inviter TEXT := upper(btrim(p_inviter_code));
  v_a       TEXT;
  v_b       TEXT;
BEGIN
  IF v_me = v_inviter THEN
    RETURN '不能添加自己为好友';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM tx_profiles WHERE code = v_inviter) THEN
    RETURN '邀请已失效，请让对方重新分享';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM tx_profiles WHERE code = v_me) THEN
    INSERT INTO tx_profiles (code, name)
    VALUES (v_me, COALESCE(NULLIF(btrim(p_me_name), ''), '旅行者'));
  END IF;

  v_a := LEAST(v_me, v_inviter);
  v_b := GREATEST(v_me, v_inviter);

  IF EXISTS (SELECT 1 FROM tx_friendships WHERE a_code = v_a AND b_code = v_b) THEN
    RETURN '你们已经是好友了';
  END IF;

  UPDATE tx_requests
     SET status = 'accepted'
   WHERE status = 'pending'
     AND ((from_code = v_me AND to_code = v_inviter)
       OR (from_code = v_inviter AND to_code = v_me));

  INSERT INTO tx_friendships (a_code, b_code)
  VALUES (v_a, v_b)
  ON CONFLICT (a_code, b_code) DO NOTHING;

  RETURN '已成为好友，双方列表已自动同步';
END
$function$;
