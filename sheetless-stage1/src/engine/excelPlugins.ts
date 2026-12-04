import {
  CellError,
  ErrorType,
  FunctionArgumentType,
  FunctionPlugin,
  HyperFormula,
  SimpleRangeValue,
  type ImplementedFunctions
} from 'hyperformula';

function scalarToText(val: unknown): string | CellError {
  if (val instanceof CellError) return val;
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'val' in val) {
    return String((val as { val: number }).val);
  }
  return String(val);
}

/**
 * Adds Excel functions not shipped in HyperFormula 3.5's default bundle:
 * - CONCAT (modern Excel replacement for CONCATENATE supporting ranges)
 * - MODE / MODE.SNGL
 * - RANK / RANK.EQ
 */
export class ExcelCompatPlugin extends FunctionPlugin {
  static implementedFunctions: ImplementedFunctions = {
    CONCAT: {
      method: 'concat',
      parameters: [{ argumentType: FunctionArgumentType.ANY }],
      repeatLastArgs: 1
    },
    MODE: {
      method: 'mode',
      parameters: [{ argumentType: FunctionArgumentType.ANY }],
      repeatLastArgs: 1
    },
    'MODE.SNGL': {
      method: 'mode',
      parameters: [{ argumentType: FunctionArgumentType.ANY }],
      repeatLastArgs: 1
    },
    RANK: {
      method: 'rank',
      parameters: [
        { argumentType: FunctionArgumentType.NUMBER },
        { argumentType: FunctionArgumentType.RANGE },
        { argumentType: FunctionArgumentType.NUMBER, optionalArg: true, defaultValue: 0 }
      ]
    },
    'RANK.EQ': {
      method: 'rank',
      parameters: [
        { argumentType: FunctionArgumentType.NUMBER },
        { argumentType: FunctionArgumentType.RANGE },
        { argumentType: FunctionArgumentType.NUMBER, optionalArg: true, defaultValue: 0 }
      ]
    }
  };

  concat(ast: { args: never[] }, state: never) {
    return this.runFunction(ast.args, state, this.metadata('CONCAT'), (...args: unknown[]) => {
      let out = '';
      for (const arg of args) {
        if (arg instanceof SimpleRangeValue) {
          for (const v of arg.valuesFromTopLeftCorner()) {
            const t = scalarToText(v);
            if (t instanceof CellError) return t;
            out += t;
          }
        } else {
          const t = scalarToText(arg);
          if (t instanceof CellError) return t;
          out += t;
        }
      }
      return out;
    });
  }

  mode(ast: { args: never[] }, state: never) {
    return this.runFunction(ast.args, state, this.metadata('MODE'), (...args: unknown[]) => {
      const counts = new Map<number, number>();
      const order: number[] = [];

      for (const arg of args) {
        const items = arg instanceof SimpleRangeValue ? arg.valuesFromTopLeftCorner() : [arg];
        for (const item of items) {
          if (item instanceof CellError) return item;
          if (typeof item === 'number' && Number.isFinite(item)) {
            if (!counts.has(item)) order.push(item);
            counts.set(item, (counts.get(item) ?? 0) + 1);
          } else if (typeof item === 'object' && item !== null && 'val' in item) {
            const n = (item as { val: number }).val;
            if (!counts.has(n)) order.push(n);
            counts.set(n, (counts.get(n) ?? 0) + 1);
          }
        }
      }

      let bestVal: number | null = null;
      let bestCount = 1;
      for (const n of order) {
        const c = counts.get(n) ?? 0;
        if (c > bestCount) {
          bestCount = c;
          bestVal = n;
        }
      }
      if (bestVal === null) {
        return new CellError(ErrorType.NA, 'No duplicate values found for MODE.');
      }
      return bestVal;
    });
  }

  rank(ast: { args: never[] }, state: never) {
    return this.runFunction(
      ast.args,
      state,
      this.metadata('RANK'),
      (target: number, range: SimpleRangeValue, order: number) => {
        const nums: number[] = [];
        for (const v of range.valuesFromTopLeftCorner()) {
          if (v instanceof CellError) return v;
          if (typeof v === 'number' && Number.isFinite(v)) {
            nums.push(v);
          } else if (typeof v === 'object' && v !== null && 'val' in v) {
            nums.push((v as { val: number }).val);
          }
        }
        if (!nums.includes(target)) {
          return new CellError(ErrorType.NA, 'Target number not found in range.');
        }
        const ascending = order !== 0;
        let rank = 1;
        for (const n of nums) {
          if (ascending ? n < target : n > target) rank++;
        }
        return rank;
      }
    );
  }
}

let registered = false;

export function ensureExcelPluginsRegistered(): void {
  if (registered) return;
  registered = true;
  HyperFormula.registerFunctionPlugin(ExcelCompatPlugin, {
    enGB: {
      CONCAT: 'CONCAT',
      MODE: 'MODE',
      'MODE.SNGL': 'MODE.SNGL',
      RANK: 'RANK',
      'RANK.EQ': 'RANK.EQ'
    }
  });
}
