export type FormulaTemplate = { id: string; label: string; latex: string; block: boolean };
type Group = { label: string; items: FormulaTemplate[] };
type Section = { label: string; groups: Group[] };
const t = (id: string, label: string, latex: string, block = false): FormulaTemplate => ({ id, label, latex, block });
const g = (label: string, ...items: FormulaTemplate[]): Group => ({ label, items });
const s = (label: string, ...groups: Group[]): Section => ({ label, groups });
const tex = String.raw;
const operators = (items: readonly (readonly [string, string])[]) => items.map(([id, label]) => t(id, label, `\\${id}`));
const colors = {
  blue: ['蓝色', '#1868c2'], brown: ['棕色', '#8c5035'], gray: ['灰色', '#696969'], green: ['绿色', '#268044'],
  orange: ['橙色', '#cc6100'], peach: ['桃色', '#dc8471'], purple: ['紫色', '#8048ad'], red: ['红色', '#c3363e'],
  tan: ['棕褐色', '#af8259'], violet: ['紫罗兰色', '#944dc1'], yellow: ['黄色', '#e6ba1e'], black: ['黑色', '#000000'], white: ['白色', '#ffffff'],
} as const;
function colorGroup(background: boolean, keys: readonly (keyof typeof colors)[]) {
  const kind = background ? '背景' : '文字';
  return g(background ? '背景颜色' : '文本颜色', ...keys.map(key => {
    const [label, hex] = colors[key];
    const latex = background ? `\\colorbox{${hex}}{Text}` : `{\\color{${hex}}\\text{Text}}`;
    return t(`${background ? 'background' : 'color'}-${key}`, label + kind, latex);
  }));
}
const sizes = [['tiny', '极小'], ['scriptsize', '脚本'], ['normalsize', '正常'], ['large', '大'],
  ['Large', '较大'], ['LARGE', '很大'], ['huge', '巨大'], ['Huge', '超大']] as const;

export const formulaTemplateCategories = [
  { label: '快捷工具', sections: [
    s('常用符号',
      g('二元计算符 Binary operations', ...operators([['times', '乘号'], ['div', '除号'], ['ast', '星号'], ['cdot', '点乘']])),
      g('二元关系符 Binary relations', ...operators([['le', '小于等于'], ['ge', '大于等于'], ['ll', '远小于'], ['gg', '远大于']])),
      g('箭头符号 Arrows', ...operators([['gets', '左箭头'], ['to', '右箭头'], ['uparrow', '上箭头'], ['downarrow', '下箭头']])),
      g('其他符号 Others', ...operators([['because', '因为'], ['therefore', '所以']]))),
    s('根式角标',
      g('根式 Radicals', t('nth-root', 'n 次方根', tex`\sqrt[n]{x}`), t('root', '平方根', tex`\sqrt{x}`)),
      g('上下标 Sub&Super', t('scripts', '四角标', tex`{}^{a}_{b}X^{c}_{d}`))),
    s('极限对数',
      g('极限 Limits', t('limit', '极限', tex`\lim_{x\to\infty} f(x)`), t('log-base', '指定底数的对数', tex`\log_{b}(x)`)),
      g('对数指数 Logarithms and exponentials', ...operators([['log', '对数'], ['lg', '常用对数'], ['ln', '自然对数'], ['exp', '指数函数']]))),
    s('三角函数', g('三角函数 Trigonometric functions', ...operators([['sin', '正弦'], ['cos', '余弦'], ['tan', '正切'], ['cot', '余切']])),
      g('双曲函数 Hyperbolic functions', ...operators([['sinh', '双曲正弦'], ['cosh', '双曲余弦'], ['tanh', '双曲正切'], ['coth', '双曲余切']]))),
  ] },
  { label: '公式模板', sections: [
    s('代数', g('', t('hypotenuse', '斜边根式', tex`\sqrt{u^2+v^2}`),
      t('fraction-power', '分式幂', tex`\left(\frac{x}{y}\right)^k=\frac{x^k}{y^k}`),
      t('quadratic', '一元二次方程求根', tex`x=\frac{-b\pm\sqrt{b^2-4ac}}{2a}`),
      t('equation-system', '方程组', tex`\begin{cases}
x=r\cos\theta \\
y=r\sin\theta
\end{cases}`, true))),
    s('矩阵', g('', t('identity-matrix', '单位矩阵', tex`\begin{pmatrix}
1 & 0 \\
0 & 1
\end{pmatrix}`, true), t('general-matrix', '一般矩阵', tex`\begin{pmatrix}
x_{11} & \cdots & x_{1n} \\
\vdots & \ddots & \vdots \\
x_{m1} & \cdots & x_{mn}
\end{pmatrix}`, true), t('bracket-matrix', '方括号矩阵', tex`A=\begin{bmatrix}
a & b & c \\
d & e & f
\end{bmatrix}`, true), t('determinant', '行列式', tex`\det A=\begin{vmatrix}
a & b \\
c & d
\end{vmatrix}`, true))),
    s('几何', g('', t('triangle', '三角形', tex`\triangle PQR`), t('parallel', '平行关系', tex`p\parallel r,\ q\parallel r\Rightarrow p\parallel q`),
      t('perpendicular', '垂直关系', tex`p\subset\alpha,\ p\perp\beta\Rightarrow\alpha\perp\beta`),
      t('plane-intersection', '平面相交', tex`\alpha\cap\beta=l,\ p\subset\alpha,\ p\perp l,\ \alpha\perp\beta\Rightarrow p\perp\beta`))),
    s('三角', g('', t('euler', '欧拉公式', tex`e^{it}=\cos t+i\sin t`),
      t('sine-half', '正弦半角平方', tex`\sin^2(t/2)=\frac{1-\cos t}{2}`), t('cosine-half', '余弦半角平方', tex`\cos^2(t/2)=\frac{1+\cos t}{2}`),
      t('tangent-half', '正切半角', tex`\tan(t/2)=\frac{\sin t}{1+\cos t}`),
      t('sine-sum', '正弦和差化积', tex`\sin u+\sin v=2\sin\frac{u+v}{2}\cos\frac{u-v}{2}`))),
  ] },
  { label: '文本样式', sections: [
    s('颜色', colorGroup(false, ['blue', 'brown', 'gray', 'green', 'orange', 'peach', 'purple', 'red', 'tan', 'violet', 'yellow', 'black']),
      colorGroup(true, ['blue', 'brown', 'gray', 'green', 'orange', 'peach', 'purple', 'red', 'yellow', 'white'])),
    s('字号', g('', ...sizes.map(([size, label]) => t(`size-${size}`, `${label}字体`, `{\\${size} \\text{Text}}`)))),
  ] },
] as const;

const templates = formulaTemplateCategories.flatMap(category => category.sections.flatMap(section => section.groups.flatMap(group => group.items)));
const byId = new Map(templates.map(item => [item.id, item]));
export function formulaTemplate(id: string) { return byId.get(id); }
