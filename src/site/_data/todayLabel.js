import dayjs from 'dayjs';
import 'dayjs/locale/ja';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(timezone);
dayjs.extend(utc);

/** サイトを生成した日。「今日」の見出しに添える。例: 12月24日（木） */
export default () => dayjs().tz('Asia/Tokyo').locale('ja').format('M月D日（dd）');
