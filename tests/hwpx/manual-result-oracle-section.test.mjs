import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('manual result oracle selects section two and rejects wrong or invalid section in both Python modes', () => {
  const make = `import base64,io,json,zipfile
p='http://www.hancom.co.kr/hwpml/2011/paragraph'
def document(result):
 b=io.BytesIO()
 with zipfile.ZipFile(b,'w') as z:
  z.writestr('Contents/section0.xml','<root><untouched>same</untouched></root>')
  z.writestr('Contents/header.xml','<header/>')
  z.writestr('Contents/section2.xml','<root xmlns:p="'+p+'"><p:p><p:fieldBegin type="FORMULA" id="7"><p:parameters><p:stringParam name="LastResult">2</p:stringParam></p:parameters></p:fieldBegin><p:t>'+result+'</p:t><p:fieldEnd beginIDRef="7"/><p:t>other</p:t></p:p></root>')
 return base64.b64encode(b.getvalue()).decode()
print(json.dumps({'before':document('2'),'after':document('changed'),'ordinal':0,'display':'changed','section':2}))`;
  const data = JSON.parse(execFileSync('python3', ['-c', make], { encoding: 'utf8' }));
  for (const flags of [[], ['-O']]) {
    const inventory = JSON.parse(
      execFileSync('python3', [...flags, 'tools/hwpx-manual-result-inventory.py'], {
        input: Buffer.from(data.before, 'base64'),
        encoding: 'utf8',
        timeout: 30000,
      }),
    );
    assert.deepEqual(inventory, [{ section: 2, ordinal: 0, localParagraph: 1 }]);
    const verify = (value) =>
      execFileSync('python3', [...flags, 'tools/hwpx-manual-result-save-oracle.py'], {
        input: JSON.stringify(value),
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 30000,
      });
    assert.match(verify(data), /Manual result complete XML and ZIP verified/);
    assert.match(verify({ ...data, selfTest: true }), /Five manual-result mutations rejected/);
    for (const section of [0, -1, true, '2', 2.5]) {
      assert.throws(
        () => verify({ ...data, section }),
        (error) =>
          error.status !== 0 &&
          /Section index|Non-target payload|Formula ordinal/.test(error.stderr.toString()),
      );
    }
    assert.throws(
      () => verify({ ...data, display: 'wrong' }),
      (error) => error.status !== 0 && /Complete XML differs/.test(error.stderr.toString()),
    );
  }
});

test('수식 결과를 바꾸면 해당 셀의 뒤 문단과 표를 담은 문단만 함께 재조판한다', () => {
  const check = `import io,zipfile,runpy,base64
verify=runpy.run_path("tools/hwpx-manual-result-save-oracle.py")["verify"]
def doc(result, lines):
 def p(i, body):
  cache = '<p:linesegarray><p:lineseg textpos="0"/></p:linesegarray>' if i in lines else ''
  return '<p:p><p:run>'+body+'</p:run> '+cache+' </p:p>'
 def cell(content): return '<p:tc><p:subList>'+content+'</p:subList></p:tc>'
 field='<p:fieldBegin type="FORMULA" id="7"/><p:t>'+result+'</p:t><p:fieldEnd beginIDRef="7"/>'
 target=cell(p(1,'before')+p(2,field)+p(3,'later'))
 host=p(0,'<p:tbl><p:tr>'+target+cell(p(4,'other'))+'</p:tr></p:tbl>')
 data=io.BytesIO()
 with zipfile.ZipFile(data,'w') as z:
  z.writestr(zipfile.ZipInfo('Contents/section0.xml'),'<root xmlns:p="http://www.hancom.co.kr/hwpml/2011/paragraph">'+host+p(5,'body')+'</root>')
 return base64.b64encode(data.getvalue()).decode()
before=doc('1',set(range(6)))
def compare(after,display='2'):
 verify(dict(before=before,after=after,display=display,ordinal=0))
compare(before,'1')
kept={1,4,5}
compare(doc('2',kept))
for i in range(6):
 try: compare(doc('2',kept ^ {i}))
 except ValueError as err:
  if not str(err).startswith('Complete XML differs:'): raise
 else: raise ValueError('Accepted incorrect line cache '+str(i))`;
  for (const flags of [[], ['-O']]) {
    execFileSync('python3', [...flags, '-c', check], { timeout: 30000 });
  }
});

test('manual result audit rejects missing duplicate empty and unknown arguments before opening files', () => {
  for (const args of [
    [],
    ['--wasm='],
    ['--wasm=a', '--wasm=b'],
    ['--fixture=x'],
    ['--history'],
    ['--root=x'],
  ]) {
    assert.throws(
      () =>
        execFileSync(process.execPath, ['tools/hwpx-manual-result-input-audit.mjs', ...args], {
          encoding: 'utf8',
          stdio: ['pipe', 'pipe', 'pipe'],
          timeout: 30000,
        }),
      (error) =>
        error.status !== 0 &&
        /MissingAuditWasm|DuplicateAuditArgument|Unknown argument/.test(error.stderr.toString()),
    );
  }
});
