import {api} from '@controleonline/ui-common/src/api';
import {loadDomainTheme,saveThemeChanges,saveThemeLayoutFlags,editorContext} from '../../components/theme-editor/themeService';
import {storeSession} from '../../session/sessionScope';
import {env} from '@env';
jest.mock('@controleonline/ui-common/src/api',()=>({api:{fetch:jest.fn()}}));
const theme={id:11,theme:'Domínio',background:4,colors:{cardBackground:'#ffffff',googleLoading:'#aabbcc'}};
beforeEach(()=>api.fetch.mockReset());
test('appearance choices, labels and colors save as scalar JSON fields while Results keeps its previous appearance',async()=>{
 const original={...theme,colors:{'indicatorCardBackground-light':'#ffffff',useModuleColors:'true',homeMetricPrimaryGlyph:'star'}};
 api.fetch.mockResolvedValueOnce(original).mockResolvedValueOnce({id:11});
 await saveThemeChanges(original,{homeMetricClosedSalesAppearance:'specific',homeMetricClosedSalesSpecificName:'v1_00560065006e006400610073',
   'homeMetricClosedSalesBackground-light':'#00ff00','indicatorCardBackground-light':'#ff0000',
   homeMetricPeriodOrdersAppearance:'primary',homeMetricClientsAppearance:'secondary',
   'homeMetricPrimaryBackground-light':'#abcdef','homeMetricSecondaryBackground-light':'#123456'},editorContext());
 const body=api.fetch.mock.calls[1][1].body;
 expect(body.colors).toMatchObject({homeMetricClosedSalesAppearance:'specific',useModuleColors:'true',
   'homeMetricClosedSalesBackground-light':'#00ff00','homeResultsBackground-light':'#ffffff','indicatorCardBackground-light':'#ff0000',
   homeMetricPeriodOrdersAppearance:'primary',homeMetricClientsAppearance:'secondary',homeMetricPrimaryGlyph:'star',
   'homeMetricPrimaryBackground-light':'#abcdef','homeMetricSecondaryBackground-light':'#123456'});
 expect(Object.keys(body.colors).some(key=>key.includes('Applied'))).toBe(false);
 expect(Object.values(body.colors).every(value=>typeof value==='string')).toBe(true);
});
test('the removed module color flag is never written to the theme JSON',async()=>{
 const existing={...theme,colors:{...theme.colors,useModuleColors:'true','navigationBackground-light':'#112233'}};
 api.fetch.mockResolvedValueOnce({domain:{id:7,themeId:11}}).mockResolvedValueOnce(existing);
 await saveThemeLayoutFlags({useModuleColors:false});
 expect(api.fetch.mock.calls.some(([,request])=>request?.method==='PUT')).toBe(false);
});
test('loads the exact domain theme rather than the selected company theme',async()=>{
  api.fetch.mockResolvedValueOnce({domain:{id:7,domain:'localhost:8081',themeId:11,canApply:true}}).mockResolvedValueOnce(theme);
  expect((await loadDomainTheme()).id).toBe(11);expect(api.fetch).toHaveBeenLastCalledWith('themes/11');
});
test('loads the exact linked theme on APIs without the domain management route', async () => {
  api.fetch.mockRejectedValueOnce(Object.assign(new Error('Not Found'), {status:404}))
    .mockResolvedValueOnce({member:[
      {id:2,domain:'another.example',theme:'/themes/5'},
      {id:7,domain:'localhost:8081',theme:'/themes/11'},
    ]})
    .mockResolvedValueOnce(theme);

  await expect(loadDomainTheme()).resolves.toMatchObject({id:11,colors:theme.colors});
  expect(api.fetch).toHaveBeenNthCalledWith(2, 'people_domains', {
    params:{domain:'localhost:8081',itemsPerPage:50},
  });
  expect(api.fetch).toHaveBeenLastCalledWith('themes/11');
});
test('does not fall back when management access is denied', async () => {
  api.fetch.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), {status:403}));
  await expect(loadDomainTheme()).rejects.toThrow('Forbidden');
  expect(api.fetch).toHaveBeenCalledTimes(1);
});
test('does not pick a theme from ambiguous legacy domain records', async () => {
  api.fetch.mockRejectedValueOnce(Object.assign(new Error('Not Found'), {status:404}))
    .mockResolvedValueOnce({'hydra:member':[
      {id:7,domain:'localhost:8081',theme:'/themes/11'},
      {id:8,domain:'localhost:8081',theme:'/themes/5'},
    ]});
  await expect(loadDomainTheme()).rejects.toThrow('não possui um tema acessível');
  expect(api.fetch).toHaveBeenCalledTimes(2);
});
test('saves only explicit edits while retaining fresh unrelated values and theme metadata',async()=>{
  api.fetch.mockResolvedValueOnce({...theme,colors:{...theme.colors,textPrimary:'#112233'}}).mockResolvedValueOnce({id:11});
  const saved=await saveThemeChanges(theme,{'cardBackground-light':'#fedcba'},editorContext());
  expect(api.fetch.mock.calls[1]).toEqual(['themes/11',{method:'PUT',body:{theme:'Domínio',background:4,colors:expect.objectContaining({cardBackground:'#ffffff',googleLoading:'#aabbcc',textPrimary:'#112233','cardBackground-light':'#fedcba'})}}]);
  expect(saved.colors.googleLoading).toBe('#aabbcc');
});
test('a concurrent change to an edited field is not overwritten',async()=>{
  api.fetch.mockResolvedValueOnce({...theme,colors:{cardBackground:'#000000'}});
  await expect(saveThemeChanges(theme,{cardBackground:'#123456'},editorContext())).rejects.toThrow('foi alterada');
  expect(api.fetch).toHaveBeenCalledTimes(1);
});
test('a session changed since the editor opened cannot save into the new context',async()=>{
  const context=editorContext();storeSession({api_key:'new-user'},env);
  await expect(saveThemeChanges(theme,{cardBackground:'#123456'},context)).rejects.toThrow('sessão');
  expect(api.fetch).not.toHaveBeenCalled();
});
test('saving drops legacy per-screen keys from the PUT body and keeps every global key (#1460)',async()=>{
 const key='screen_005b0022004d0041004e00410047004500520022005d__cardBackground-light';
 const stored={...theme,colors:{...theme.colors,showLeftMenu:'false',[key]:'#123456',[`q-${key}`]:'#123456'}};
 api.fetch.mockResolvedValueOnce(stored).mockResolvedValueOnce({id:11});
 const saved=await saveThemeChanges(theme,{textPrimary:'#abcdef',[key]:'#654321'},editorContext());
 const body=api.fetch.mock.calls[1][1].body;
 expect(body.background).toBe(4);
 expect(body.colors).toMatchObject({cardBackground:'#ffffff',googleLoading:'#aabbcc',showLeftMenu:'false',textPrimary:'#abcdef'});
 expect(Object.keys(body.colors).filter(name=>name.startsWith('screen_') || name.startsWith('q-screen_'))).toEqual([]);
 expect(Object.keys(saved.colors).some(name=>name.includes('screen_'))).toBe(false);
});
test('layout flags save on the theme record without leaking legacy per-screen keys (#1460)',async()=>{
 const key='screen_005b__cardBackground-light';
 const stored={...theme,colors:{...theme.colors,[key]:'#123456'}};
 api.fetch.mockResolvedValueOnce({domain:{id:7,themeId:11}}).mockResolvedValueOnce(stored)
   .mockResolvedValueOnce(stored).mockResolvedValueOnce({id:11});
 await saveThemeLayoutFlags({showLeftMenu:false,showModulesAsIcons:true});
 const put=api.fetch.mock.calls.find(([,request])=>request?.method==='PUT');
 expect(put[0]).toBe('themes/11');
 expect(put[1].body.colors).toMatchObject({showLeftMenu:'false',homeModulesLayout:'buttons',cardBackground:'#ffffff'});
 expect(put[1].body.colors[key]).toBeUndefined();
});

test('saving a content color retains the original chrome color after reload',async()=>{
 const original={...theme,colors:{'textMuted-light':'#112233','textMuted-dark':'#ddeeff'}};
 api.fetch.mockResolvedValueOnce(original);
 const loaded=await loadDomainTheme({themeId:11});
 api.fetch.mockResolvedValueOnce(original).mockResolvedValueOnce({id:11});
 await saveThemeChanges(loaded,{'textMuted-light':'#ff0000'},editorContext());
 const stored=api.fetch.mock.calls[2][1].body;
 api.fetch.mockResolvedValueOnce(stored);
 const reloaded=await loadDomainTheme({themeId:11});
 expect(reloaded.colors['textMuted-light']).toBe('#ff0000');
 expect(reloaded.colors['navigationCaptionText-light']).toBe('#112233');
 expect(reloaded.colors['navigationCaptionText-dark']).toBe('#ddeeff');
});

test('a new domain binding does not reuse the pending colors from the previous theme',async()=>{
  let resolvePrevious;
  api.fetch.mockReturnValueOnce(new Promise(resolve=>{resolvePrevious=resolve;}))
    .mockResolvedValueOnce({id:5,theme:'Novo',colors:{}});
  const previous=loadDomainTheme({themeId:11});
  const next=loadDomainTheme({themeId:5});
  await expect(next).resolves.toMatchObject({id:5});
  resolvePrevious(theme);
  await expect(previous).rejects.toThrow('tema mudou');
});
