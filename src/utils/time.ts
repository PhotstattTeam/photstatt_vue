//此组件用于纯时间计算和格式化

//将毫秒数定义为常量，便于人读
export const FIVE_MINUTES_MS = 5 * 60_000
const ONE_HOUR = 60 * 60_000

//5min刻度取整
export function floorToFiveMinutes(timestamp: number): number {
    return Math.floor(timestamp / FIVE_MINUTES_MS) * FIVE_MINUTES_MS;
}
//鬼脑发力，除5分钟的毫秒数，用mathfloor舍弃多余小数部分

//生成默认计划时间段
export function defaultPlanRange(now?: number): {
    startAt: number;
    endAt: number;
} {
    const startAt = floorToFiveMinutes(now ?? Date.now());
    return {
        startAt,
        endAt: startAt + ONE_HOUR
    }
}
//新建日程默认填入一小时，对于当前时间，如果外部有信息就用传入值，否则截取系统时间

//时间段合法校验
export function isValidPlanRange(startAt: number, endAt: number): boolean{
    return Number.isFinite(startAt) && Number.isFinite(endAt) && endAt > startAt;
}
//拦截NaN，无限，结束不可在开始之前

//时间拆解组件
function getLocalDateTimeParts(timestanp: number):{
    date: string
    time: string
} {
    const formatter = new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    //输出内容格式化为标准格式
    const parts = formatter.formatToParts(new Date(timestanp));
    /*
    将时间数据拆为零碎数组
    【
        { type:'year', value:'2077'}
        { type:'literal', value:'/'}
        ...
    】
    */
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    //将零碎数组转化为字典
    const hour = map.hour === '24' ? '00' : map.hour;
    //第一次自动化检测时发现，24点和00点出现冲突，改为将24点格式化为00
    return{
        date: `${map.year}-${map.month}-${map.day}`,
        time:`${hour}:${map.minute}`,
    };
    //按自定义格式重新组装数组，返回到formatPlanDateTime和formatPlanRange
}

//规定界面展示格式
export function formatPlanDateTime(timestamp: number): string {
    const { date, time } = getLocalDateTimeParts(timestamp);
    return `${date} ${time}`;
}
//单点时间格式，直接输出xxxx/xx/xx xx:xx，在详细抽屉，历史记录中复用
export function formatPlanRange(startAt:number, endAt:number): string {
    const start = getLocalDateTimeParts(startAt);
    const end = getLocalDateTimeParts(endAt);

    if (start.date === end.date) {
        return `${start.date} ${start.time} - ${end.time}`;
    }
    return `${start.date} ${start.time} - ${end.date} ${end.time}`;
}
//时间段格式化输出xxxx/xx/xx xx:xx -- xx:xx
//二编：发现当跨日期的时候会存在歧义，于是添加模块判定是否同一日期，true则和原本一样，否则改为xxxx/xx/xx xx:xx - xxxx/xx/xx xx:xx