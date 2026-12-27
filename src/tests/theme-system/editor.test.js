import React from 'react';
import renderer,{act} from 'react-test-renderer';
import ThemeColorEditor from '../../components/theme-editor/ThemeColorEditor';
import {previewTheme,clearThemePreview} from '../../styles/themeRuntime';
import {saveThemeChanges} from '../../components/theme-editor/themeService';
import {themeFieldLabel} from '../../styles/themeEditorModel';
import {metricChoiceKey, appearanceName} from '../../styles/homeMetricAppearance';
jest.mock('../../styles/themeRuntime',()=>({useThemeRuntime:()=>({mode:'light',themeId:1}),previewTheme:jest.fn(),clearThemePreview:jest.fn(),setThemeMode:jest.fn()}));
jest.mock('../../components/theme-editor/themeService',()=>({editorContext:()=> 'context',loadDomainTheme:jest.fn().mockResolvedValue({id:1}),saveThemeChanges:jest.fn()}));
let mockWidth=1440;
jest.mock('react-native',()=>({...jest.requireActual('react-native'),useWindowDimensions:()=>({width:mockWidth,height:852})}));
const theme={id:1,theme:'Local',colors:{cardBackground:'#ffffff',googleLoading:'#abcdef'}};
const findField=(tree,mode)=>tree.root.findAllByType('TextInput').find(node=>node.props.accessibilityLabel===`cardBackground — ${mode}`);
const press=(tree,label)=>tree.root.findAllByType('Pressable').find(node=>node.findAllByType('Text').some(text=>text.children.join('')===label));
beforeEach(()=>saveThemeChanges.mockClear());
test('indicator appearance choices and renames remain drafts until saved and can be cancelled',async()=>{
 saveThemeChanges.mockClear();previewTheme.mockClear();let tree;
 const metricTheme={id:1,theme:'Local',colors:{'indicatorCardBackground-light':'#ffffff','indicatorCardBackground-dark':'#112233'}};
 await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={metricTheme} homeMetric="closed-sales" concise selectedTokens={['not-an-editable-alias']}/>);});
 expect(tree.root.findAllByProps({accessibilityLabel:'Ícone da aparência'})).toHaveLength(0);
 const choose=label=>tree.root.findByProps({accessibilityLabel:label});
 await act(async()=>choose('Aparência Primária').props.onPress());
 expect(choose('homeMetricPrimaryBackground — claro').props.value).toBe('#ffffff');
 await act(async()=>choose('homeMetricPrimaryBackground — claro').props.onChangeText('#00ff00'));
 await act(async()=>choose('Aparência Específica').props.onPress());
 await act(async()=>choose('Nome da aparência específica').props.onChangeText('Vendas em destaque'));
 await act(async()=>choose('homeMetricClosedSalesBackground — claro').props.onChangeText('#abcdef'));
 const draft=previewTheme.mock.calls.at(-1)[0];
 expect(draft[metricChoiceKey('closed-sales')]).toBe('specific');
 expect(appearanceName(draft,'closed-sales')).toBe('Vendas em destaque');
 expect(saveThemeChanges).not.toHaveBeenCalled();
 await act(async()=>tree.update(<ThemeColorEditor theme={metricTheme} homeMetric="clients" concise />));
 expect(choose('Aparência Padrão').props.accessibilityState.checked).toBe(true);
 await act(async()=>tree.update(<ThemeColorEditor theme={metricTheme} homeMetric="closed-sales" concise />));
 expect(choose('Aparência Específica').props.accessibilityState.checked).toBe(true);
 expect(choose('Nome da aparência específica').props.value).toBe('Vendas em destaque');
 expect(choose('homeMetricClosedSalesBackground — claro').props.value).toBe('#abcdef');
 await act(async()=>press(tree,'Cancelar').props.onPress());
 expect(choose('Aparência Padrão').props.accessibilityState.checked).toBe(true);
 await act(async()=>choose('Aparência Secundária').props.onPress());
 saveThemeChanges.mockResolvedValueOnce({id:1});
 await act(async()=>press(tree,'Salvar cores').props.onPress());
 expect(saveThemeChanges).toHaveBeenCalledWith(metricTheme,{[metricChoiceKey('closed-sales')]:'secondary'},'context');
 await act(async()=>tree.unmount());
});
test('editing a shared color initializes both modes, previews locally and cancels without saving',async()=>{
  let tree;await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme} selectedTokens={['cardBackground']}/>);});
  expect(saveThemeChanges).not.toHaveBeenCalled();
  await act(async()=>findField(tree,'claro').props.onChangeText('#112233'));
  expect(findField(tree,'escuro').props.value).toBe('#ffffff');
  expect(previewTheme.mock.calls.at(-1)[0]).toMatchObject({'cardBackground-light':'#112233','cardBackground-dark':'#ffffff',googleLoading:'#abcdef'});
  await act(async()=>press(tree,'Cancelar').props.onPress());
  expect(findField(tree,'claro').props.value).toBe('#ffffff');expect(saveThemeChanges).not.toHaveBeenCalled();
  expect(clearThemePreview).toHaveBeenCalled();await act(async()=>tree.unmount());
});
test('only the explicit save persists changes; a denied save keeps the draft and error visible',async()=>{
  saveThemeChanges.mockClear();saveThemeChanges.mockRejectedValueOnce(new Error('Sem permissão'));
  let tree;await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme} selectedTokens={['cardBackground']}/>);});
  await act(async()=>findField(tree,'escuro').props.onChangeText('#000000'));
  await act(async()=>press(tree,'Salvar cores').props.onPress());
  expect(saveThemeChanges).toHaveBeenCalledTimes(1);expect(findField(tree,'escuro').props.value).toBe('#000000');
  expect(tree.root.findAllByProps({accessibilityRole:'alert'})[0].children.join('')).toContain('Sem permissão');
  await act(async()=>tree.unmount());
});

test('mobile modes use a single column and touch-sized fields while preserving explicit save and cancel',async()=>{
 mockWidth=393;saveThemeChanges.mockClear();let tree;
 await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme} selectedTokens={['cardBackground']}/>);});
 const field=findField(tree,'claro');expect(field.props.style.flat().filter(Boolean)).toContainEqual({minHeight:44,fontSize:16});
 const modes=tree.root.findAllByType('View').find(n=>Array.isArray(n.props.style)&&n.props.style.some(s=>s?.flexDirection==='column'));
 expect(modes).toBeDefined();expect(saveThemeChanges).not.toHaveBeenCalled();
 await act(async()=>field.props.onChangeText('#334455'));await act(async()=>press(tree,'Cancelar').props.onPress());
 expect(findField(tree,'claro').props.value).toBe('#ffffff');expect(saveThemeChanges).not.toHaveBeenCalled();await act(async()=>tree.unmount());mockWidth=1440;
});
test('variation editing shows inherited values but saves only the explicit variation and can return to the default',async()=>{
 saveThemeChanges.mockClear();saveThemeChanges.mockResolvedValueOnce({id:1});let tree;
 const theme={id:1,theme:'Local',colors:{'cardBackground-light':'#112233','cardBackground-dark':'#445566'}};
 await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme} selectedTokens={['indicatorCardBackground']}/>);});
 const field=()=>tree.root.findAllByType('TextInput').find(node=>node.props.accessibilityLabel===`${themeFieldLabel('indicatorCardBackground')} — claro`);
 expect(field().props.value).toBe('#112233');
 await act(async()=>field().props.onChangeText('#abcdef'));
 expect(previewTheme.mock.calls.at(-1)[0]).toEqual({...theme.colors,'indicatorCardBackground-light':'#abcdef'});
 await act(async()=>press(tree,'Salvar cores').props.onPress());
 expect(saveThemeChanges.mock.calls[0][1]).toEqual({'indicatorCardBackground-light':'#abcdef'});
 await act(async()=>field().props.onChangeText('#abcdef'));
 const reset=tree.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel==='Usar padrão indicatorCardBackground claro');
 await act(async()=>reset.props.onPress());expect(field().props.value).toBe('#112233');
 await act(async()=>press(tree,'Cancelar').props.onPress());await act(async()=>tree.unmount());
});
test('edits always save global theme tokens, never per-screen keys (#1460)',async()=>{
 saveThemeChanges.mockClear();saveThemeChanges.mockResolvedValueOnce({id:1});let tree;
 const theme={id:1,theme:'Local',colors:{'cardBackground-light':'#112233','cardBackground-dark':'#445566'}};
 // A legacy caller passing a screen must not create a scoped key any more.
 const props={theme,selectedTokens:['cardBackground'],concise:true,screen:{id:'FinancialHubPage',label:'Centro financeiro'}};
 await act(async()=>{tree=renderer.create(<ThemeColorEditor {...props}/>);});
 expect(findField(tree,'claro').props.value).toBe('#112233');
 await act(async()=>findField(tree,'claro').props.onChangeText('#abcdef'));
 expect(previewTheme.mock.calls.at(-1)[0]).toEqual({...theme.colors,'cardBackground-light':'#abcdef'});
 await act(async()=>press(tree,'Salvar cores').props.onPress());
 expect(saveThemeChanges.mock.calls[0][1]).toEqual({'cardBackground-light':'#abcdef'});
 expect(Object.keys(saveThemeChanges.mock.calls[0][1]).some(key=>key.startsWith('screen_'))).toBe(false);
 await act(async()=>tree.unmount());
});

test('Cancelar descarta a prévia e fecha a edição quando onClose é informado',async()=>{
  const onClose=jest.fn();clearThemePreview.mockClear();let tree;
  await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme} selectedTokens={['cardBackground']} onClose={onClose}/>);});
  await act(async()=>press(tree,'Cancelar').props.onPress());
  expect(onClose).toHaveBeenCalledTimes(1);expect(clearThemePreview).toHaveBeenCalled();
  await act(async()=>tree.unmount());
});

test('hex sem # é gravado com # (cores de 3, 6 e 8 dígitos) e entradas parciais não são alteradas',async()=>{
  const {normalizeThemeValue}=require('../../styles/themeEditorModel');
  expect(normalizeThemeValue('cardBackground','FFF')).toBe('#FFF');
  expect(normalizeThemeValue('cardBackground','1c8fbd')).toBe('#1c8fbd');
  expect(normalizeThemeValue('cardBackground','1c8fbd80')).toBe('#1c8fbd80');
  expect(normalizeThemeValue('cardBackground','1c8fb')).toBe('1c8fb');
  expect(normalizeThemeValue('cardBackground','#1c8fbd')).toBe('#1c8fbd');
  expect(normalizeThemeValue('buttonDisabledOpacity','100')).toBe('100');
  saveThemeChanges.mockClear();saveThemeChanges.mockResolvedValueOnce({id:1,colors:{}});let tree;
  await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme} selectedTokens={['cardBackground']}/>);});
  await act(async()=>findField(tree,'escuro').props.onChangeText('112233'));
  expect(findField(tree,'escuro').props.value).toBe('#112233');
  await act(async()=>press(tree,'Salvar cores').props.onPress());
  expect(saveThemeChanges.mock.calls[0][1]['cardBackground-dark']).toBe('#112233');
  await act(async()=>tree.unmount());
});

test('o catálogo completo abre com grupos recolhidos e monta os campos só ao expandir',async()=>{
  let tree;await act(async()=>{tree=renderer.create(<ThemeColorEditor theme={theme}/>);});
  const inputs=()=>tree.root.findAll(n=>n.props.accessibilityLabel&&/— claro/.test(String(n.props.accessibilityLabel))&&n.props.onChangeText);
  expect(inputs().length).toBe(0);
  const header=tree.root.findAll(n=>n.props.accessibilityRole==='button'&&n.props.accessibilityState&&n.props.accessibilityState.expanded===false&&n.props.onPress)[0];
  await act(async()=>header.props.onPress());
  expect(inputs().length).toBeGreaterThan(0);
  await act(async()=>tree.unmount());
});
