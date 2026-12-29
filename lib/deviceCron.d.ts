import type { CronData } from './index';
import { Err, Valid } from './result';
declare const checkDeviceCron: (cronString: string) => Err<CronData, string[]> | Valid<CronData, string[]>;
export default checkDeviceCron;
