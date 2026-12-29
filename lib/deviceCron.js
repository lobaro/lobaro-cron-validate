"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const result_1 = require("./result");
/**
 * Checks for the preset `lobaro-device-cron`. They follow the CRON parser of
 * the devices, a fork of https://github.com/staticlibs/ccronexpr, instead of
 * the options of the other presets.
 *
 * Stricter than the parser on purpose, because it misreads or never runs these,
 * or they are likely typos: ranges like `5-1`, `L` and `5L` in lists of days of week, days from 30 with `H` as month,
 * day of month `0` (also `0/5`), empty list elements and `?` in a list.
 */
// The devices refuse longer expressions
const MAX_LENGTH = 255;
const FIELDS = [
    { type: 'seconds', min: 0, max: 59, maxHash: 59 },
    { type: 'minutes', min: 0, max: 59, maxHash: 59 },
    { type: 'hours', min: 0, max: 23, maxHash: 23 },
    { type: 'daysOfMonth', min: 1, max: 31, maxHash: 27 },
    {
        type: 'months',
        min: 1,
        max: 12,
        maxHash: 12,
        aliases: [
            '',
            'JAN',
            'FEB',
            'MAR',
            'APR',
            'MAY',
            'JUN',
            'JUL',
            'AUG',
            'SEP',
            'OCT',
            'NOV',
            'DEC',
        ],
    },
    {
        type: 'daysOfWeek',
        min: 0,
        max: 7,
        maxHash: 7,
        aliases: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    },
];
const isDayField = (field) => field.type === 'daysOfMonth' || field.type === 'daysOfWeek';
const isBlankDay = (value) => value === '*' || value === '?';
// The devices read names in any case, they are not case-insensitive otherwise
const replaceAliases = (value, { aliases }) => aliases
    ? value
        .toUpperCase()
        .replace(/[A-Z]{3}/g, name => aliases.includes(name) ? `${aliases.indexOf(name)}` : name)
    : value;
const checkNumber = (value, field) => {
    const number = Number(value);
    if (number < field.min) {
        return `Number ${number} of ${field.type} field is smaller than lower limit '${field.min}'`;
    }
    if (number > field.max) {
        return `Number ${number} of ${field.type} field is bigger than upper limit '${field.max}'`;
    }
    return undefined;
};
const checkRange = (start, end, field) => {
    var _a;
    if (Number(start) > Number(end)) {
        return `Lower range end '${start}' is bigger than upper range end '${end}' of ${field.type} field.`;
    }
    return (_a = checkNumber(start, field)) !== null && _a !== void 0 ? _a : checkNumber(end, field);
};
const checkStep = (step, field) => {
    if (Number(step) === 0) {
        return `Step '${step}' of ${field.type} field cannot be zero.`;
    }
    return Number(step) > field.max
        ? `Step '${step}' of ${field.type} field is bigger than the upper limit '${field.max}'.`
        : undefined;
};
const checkHash = (hash, field) => {
    var _a;
    const [, start, end, step] = hash;
    // Days of week start with 1 for `H`
    const hashField = Object.assign(Object.assign({}, field), { min: field.type === 'daysOfWeek' ? 1 : field.min, max: field.maxHash });
    if (start !== undefined) {
        if (Number(end) === 0) {
            return `Range of 'H' in ${field.type} field cannot end with zero.`;
        }
        return ((_a = checkRange(start, end, hashField)) !== null && _a !== void 0 ? _a : (step === undefined ? undefined : checkStep(step, field)));
    }
    if (step === undefined) {
        return undefined;
    }
    // `H` is a value below the step then, so there has to be one
    const maxStep = Math.min(hashField.max + 1, field.max);
    return Number(step) <= hashField.min || Number(step) > maxStep
        ? `Step '${step}' of 'H' in ${field.type} field has to be ${hashField.min + 1}-${maxStep}.`
        : undefined;
};
const HASH = 'H(?:\\((\\d{1,2})-(\\d{1,2})\\))?';
const checkElement = (element, field) => {
    var _a;
    const plain = element.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (plain) {
        const [, start, end, step] = plain;
        return ((_a = (start === undefined
            ? undefined
            : checkRange(start, end !== null && end !== void 0 ? end : start, field))) !== null && _a !== void 0 ? _a : (step === undefined ? undefined : checkStep(step, field)));
    }
    const hash = element.match(new RegExp(`^${HASH}(?:/(\\d{1,2}))?$`));
    if (hash) {
        return checkHash(hash, field);
    }
    if (isDayField(field)) {
        // Last day with an offset
        if (/^L(-(0?[1-9]|[1-9]\d))?$/.test(element)) {
            return undefined;
        }
        // Nearest weekday (3W, HW, LW) or last weekday of the month (5L, HL)
        const suffix = field.type === 'daysOfMonth' ? 'W' : 'L';
        if (element === 'LW' && suffix === 'W') {
            return undefined;
        }
        const day = element.match(suffix === 'W' ? /^(\d+)W$/ : /^(\d)L$/);
        if (day) {
            return checkNumber(day[1], field);
        }
        const hashedDay = element.match(new RegExp(`^${HASH}${suffix}$`));
        if (hashedDay) {
            return checkHash(hashedDay, field);
        }
    }
    return `Element '${element}' of ${field.type} field is invalid.`;
};
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const getMonths = (element) => {
    if (element.startsWith('H')) {
        // Depends on the device, so the days have to fit the shortest month
        return [2];
    }
    const [range, step] = element.split('/');
    const [start, end = step ? '12' : start] = range.split('-');
    const [first, last] = range === '*' ? [1, 12] : [Number(start), Number(end)];
    return DAYS_IN_MONTH.map((_, index) => index + 1).filter(month => month >= first &&
        month <= last &&
        (month - first) % Number(step !== null && step !== void 0 ? step : 1) === 0);
};
// Dates like April 31 never occur, the devices fail to find the next run then.
// Expects valid fields without aliases.
const hasExistingDate = (daysOfMonth, months) => {
    // `*/5` starts with day 5 on the devices. Elements without a number at the
    // start, like `*`, `H` or `L`, fit every month
    const firstDay = Math.min(...daysOfMonth
        .split(',')
        .map(day => { var _a, _b; return Number((_b = (_a = day.match(/^(?:\*\/)?(\d+)/)) === null || _a === void 0 ? void 0 : _a[1]) !== null && _b !== void 0 ? _b : 1); }));
    return months
        .split(',')
        .flatMap(getMonths)
        .some(month => firstDay <= DAYS_IN_MONTH[month - 1]);
};
const checkDeviceCron = (cronString) => {
    const values = cronString.trim().split(/ +/);
    const errors = [];
    if (cronString.length > MAX_LENGTH) {
        errors.push(`Expected at most ${MAX_LENGTH} characters.`);
    }
    else if (values.length !== FIELDS.length) {
        errors.push(`Expected 6 values, but got ${values.length}.`);
    }
    else {
        FIELDS.forEach((field, index) => {
            if (isDayField(field) && values[index] === '?') {
                return;
            }
            const elements = replaceAliases(values[index], field).split(',');
            elements.forEach(element => {
                const error = checkElement(element, field);
                if (error) {
                    errors.push(error);
                }
            });
            // Next to other days, the devices misread a plain `L` and run a last weekday
            // (`5L`) never or only one of several
            if (field.type === 'daysOfWeek' &&
                elements.length > 1 &&
                elements.some(element => element.endsWith('L'))) {
                errors.push("'L' and last weekdays like '5L' cannot be used in lists of daysOfWeek field.");
            }
        });
        if (!isBlankDay(values[3]) && !isBlankDay(values[5])) {
            errors.push('Cannot specify both daysOfMonth and daysOfWeek field.');
        }
        if (errors.length === 0 &&
            !hasExistingDate(values[3], replaceAliases(values[4], FIELDS[4]))) {
            errors.push('The daysOfMonth do not exist in any of the months.');
        }
    }
    if (errors.length > 0) {
        return (0, result_1.err)(errors.map(error => `${error} (Input cron: '${cronString}')`));
    }
    const [seconds, minutes, hours, daysOfMonth, months, daysOfWeek] = values;
    return (0, result_1.valid)({ seconds, minutes, hours, daysOfMonth, months, daysOfWeek });
};
exports.default = checkDeviceCron;
