/**
 * 交通票据图片识别云函数（OCR / 多模态视觉识别）
 * ============================================================
 * 职责：接收云存储中的车票/机票/行程单图片 fileID，调用微信云开发 AI 扩展能力
 *       （wx.cloud.extend.AI，基础库 3.15.1+，小程序成长计划赠送 Token 额度），
 *       把图片中的交通信息识别为纯文本返回；结构化解析交由前端 utils/ticket-parser.js，
 *       保证「识别」与「校对/解析」分离，用户可手动修正文本后重新解析。
 *
 * 隐私约束：
 *   - 票据图片含个人身份与行程信息，前端上传到私有目录 tickets/{openid}/...；
 *   - 云函数只返回识别出的文字与临时链接，不把图片永久公开链接写入数据库；
 *   - 提示词明确要求忽略/不输出身份证号等敏感字段。
 *
 * 入参：{ action: 'recognize', fileID: 'cloud://...' } 或 { fileIDs: [...] }
 * 出参：{ ok, data: { results: [{fileID, text, source}], source } } 或 { ok: false, code, msg }
 *
 * 依赖：wx-server-sdk（云端安装依赖）；云开发环境需支持 AI 扩展能力。
 * 失败兜底：返回明确 code，前端保留原图并引导「手动校对」，不编造识别结果。
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

/** 识别提示词：只提取交通规划所需字段，并要求逐行原样输出便于正则解析 */
const PROMPT = [
    '你是一个交通票据信息提取助手。请仔细识别图片中的车票、机票、行程单或打车/客运凭证，',
    '严格按下面格式逐行输出识别到的文字，不要解释、不要编造看不清的内容：',
    '票据类型：铁路/航班/客运/网约车',
    '车次或航班号：',
    '出发站或出发机场：',
    '到达站或到达机场：',
    '出发日期：YYYY-MM-DD',
    '出发时间：HH:mm',
    '到达时间：HH:mm',
    '票价：数字',
    '座位或舱位：',
    '注意：不要输出身份证号、姓名、手机号等个人敏感信息；看不清的字段留空即可。',
].join('\n');

/** 从模型返回内容中取出纯文本（兼容字符串与内容块数组） */
function extractText(content) {
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) {
        return content.map(function (part) {
            if (typeof part === 'string') return part;
            return (part && typeof part.text === 'string') ? part.text : '';
        }).join('\n').trim();
    }
    return '';
}

/** 调用云开发 AI 视觉模型识别单张图片 */
async function recognizeOne(fileID) {
    // 换成临时 https 链接（私有读文件仅云函数可生成，有效期短）
    const urlRes = await cloud.getTempFileURL({ fileList: [fileID] });
    const item = urlRes && urlRes.fileList && urlRes.fileList[0];
    if (!item || !item.tempFileURL) throw new Error('图片临时链接获取失败');

    // 云函数 SDK 新版本在 cloud.extend.AI 上提供扩展能力
    const ai = cloud.extend && cloud.extend.AI;
    if (!ai || typeof ai.createModel !== 'function') {
        const err = new Error('云函数 SDK 暂不支持 AI 扩展能力，请升级 wx-server-sdk 或改用手动校对');
        err.code = 'AI_UNAVAILABLE';
        throw err;
    }

    const provider = ai.createModel('cloudbase');
    const res = await provider.generateText({
        model: 'deepseek-v4.1-flash',
        messages: [{
            role: 'user',
            content: [
                { type: 'text', text: PROMPT },
                { type: 'image_url', image_url: { url: item.tempFileURL } },
            ],
        }],
    });

    const content = res && res.choices && res.choices[0] && res.choices[0].message
        ? res.choices[0].message.content : '';
    const text = extractText(content);
    if (!text) throw new Error('未识别到有效文字，请尝试重新拍摄或手动校对');
    return {
        fileID: fileID,
        text: text,
        source: '云开发 AI 视觉识别',
    };
}

/**
 * 云函数入口
 * @param {object} event { action, fileID, fileIDs }
 */
exports.main = async function (event) {
    try {
        const action = (event && event.action) || 'recognize';
        if (action !== 'recognize') {
            return { ok: false, code: 'BAD_ACTION', msg: '不支持的操作：' + action };
        }
        const list = (event && event.fileIDs && Array.isArray(event.fileIDs))
            ? event.fileIDs : (event && event.fileID ? [event.fileID] : []);
        const fileIDs = list.filter(function (f) { return typeof f === 'string' && f.indexOf('cloud://') === 0; });
        if (!fileIDs.length) {
            return { ok: false, code: 'NO_FILE', msg: '请先上传车票图片到云存储' };
        }

        const results = [];
        const errors = [];
        // 逐张识别，单张失败不影响其余票据；最多 3 张，避免云函数超时
        for (let i = 0; i < Math.min(fileIDs.length, 3); i += 1) {
            try {
                results.push(await recognizeOne(fileIDs[i]));
            } catch (e) {
                errors.push({ fileID: fileIDs[i], msg: (e && e.message) || '识别失败', code: e && e.code || 'RECOGNIZE_FAIL' });
            }
        }
        if (!results.length) {
            return {
                ok: false,
                code: errors[0] && errors[0].code || 'RECOGNIZE_FAIL',
                msg: (errors[0] && errors[0].msg) || '票据识别失败，请手动校对',
                errors: errors,
            };
        }
        return {
            ok: true,
            data: {
                results: results,
                source: '云开发 AI 视觉识别（结果可手动校对，以官方票据为准）',
                errors: errors,
            },
        };
    } catch (err) {
        return {
            ok: false,
            code: 'CLOUD_ERROR',
            msg: (err && err.message) || '云函数执行失败，请检查云开发环境',
        };
    }
};
