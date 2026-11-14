
// Separate synthetic form for native edge cases that no domain form exposes together.
export const formFixtureSource = `
import { VectorField } from '/src/ui/VectorField';
import { VectorTextarea } from '/src/ui/VectorTextarea';
const fixture = document.createElement('div');
fixture.id = 'vector-form-fixture'; fixture.hidden = true;
fixture.style.cssText = 'position:fixed;inset:40px auto auto 40px;padding:20px;z-index:10000;background:var(--surface);width:340px';
document.body.append(fixture);
function FormFixture() {
  const [secret, setSecret] = React.useState('');
  const [text, setText] = React.useState('');
  return <form style={{display:'grid',gap:10}}>
    <label style={{display:'grid',gap:4}}>测试密码<VectorField type="password" aria-label="测试密码" value={secret} onChange={e=>setSecret(e.target.value)} style={{width:'100%',padding:'8px',fontSize:16}} /></label>
    <label style={{display:'grid',gap:4}}>测试多行<VectorTextarea aria-label="测试多行" value={text} onChange={e=>setText(e.target.value)} rows={4} style={{width:'100%',padding:'8px',fontSize:16,lineHeight:'24px',resize:'both'}} /></label>
    <label style={{display:'grid',gap:4}}>测试数字<VectorField type="number" aria-label="测试数字" min={1} max={10} step={1} defaultValue="4" style={{width:'100%',padding:'8px',fontSize:16}} /></label>
    <button type="reset">重置测试数字</button>
  </form>;
}
createRoot(fixture).render(<FormFixture />);
`;
