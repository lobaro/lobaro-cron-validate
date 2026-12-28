"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const result_1 = require("./result");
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
const HASH = 'H(?:\\((\\d+)-(\\d+)\\))?';
const checkElement = (element, field) => {
    var _a;
    const plain = element.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (plain) {
        const [, start, end, step] = plain;
        return ((_a = (start === undefined
            ? undefined
            : checkRange(start, end !== null && end !== void 0 ? end : start, field))) !== null && _a !== void 0 ? _a : (step === undefined ? undefined : checkStep(step, field)));
    }
    const hash = element.match(new RegExp(`^${HASH}(?:/(\\d+))?$`));
    if (hash) {
        return checkHash(hash, field);
    }
    if (isDayField(field)) {
        // Last day with an offset
        if (/^L(-0*[1-9]\d*)?$/.test(element)) {
            return undefined;
        }
        // Nearest weekday (3W, HW, LW) or last weekday of the month (5L, HL)
        const suffix = field.type === 'daysOfMonth' ? 'W' : 'L';
        if (element === 'LW' && suffix === 'W') {
            return undefined;
        }
        const day = element.match(new RegExp(`^(\\d+)${suffix}$`));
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
// The devices misread a plain `L` in a list and never run a last weekday (`5L`)
// next to other days
const isDaysOfWeekList = (elements) => elements.length === 1 ||
    elements.every(element => /.L$/.test(element)) ||
    !elements.some(element => element.endsWith('L'));
const checkDeviceCron = (cronString) => {
    const values = cronString.trim().split(/ +/);
    const errors = [];
    if (values.length !== FIELDS.length) {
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
            if (field.type === 'daysOfWeek' && !isDaysOfWeekList(elements)) {
                errors.push("'L' of daysOfWeek field can only be used in lists like '1L,5L'.");
            }
        });
        if (!isBlankDay(values[3]) && !isBlankDay(values[5])) {
            errors.push('Cannot specify both daysOfMonth and daysOfWeek field.');
        }
    }
    if (errors.length > 0) {
        return (0, result_1.err)(errors.map(error => `${error} (Input cron: '${cronString}')`));
    }
    const [seconds, minutes, hours, daysOfMonth, months, daysOfWeek] = values;
    return (0, result_1.valid)({ seconds, minutes, hours, daysOfMonth, months, daysOfWeek });
};
exports.default = checkDeviceCron;
