import React from 'react';
import renderer, {act} from 'react-test-renderer';
import ManagerCompanySelector from '../../components/manager-preview/ManagerCompanySelector';
let mockCompanies;
let mockWidth = 400;
const mockSelect = jest.fn();
jest.mock('react-native', () => ({Modal:'Modal',Pressable:'Pressable',ScrollView:'ScrollView',Text:'Text',View:'View',StyleSheet:{create:x=>x,absoluteFill:{}},useWindowDimensions:()=>({width:mockWidth,height:875})}));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native',()=>({NavigationContext:require('react').createContext({navigate:(...args)=>mockNavigate(...args)})}));
jest.mock('react-native-safe-area-context',()=>({useSafeAreaInsets:()=>({top:0,bottom:24})}));
jest.mock('../../components/HomeIcon',()=> 'Icon');
jest.mock('../../components/manager-preview/ManagerBrand',()=> ({__esModule:true,default:'Brand',CompanyName:'CompanyName'}));
jest.mock('../../components/manager-preview/ManagerCompanyLogo',()=> 'Avatar');
jest.mock('@store',()=>({useStore:()=>({getters:{companies:mockCompanies,currentCompany:mockCompanies[0]},actions:{setCurrentCompany:mockSelect}})}));
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;mockWidth=400;mockSelect.mockClear();mockNavigate.mockClear();mockCompanies=[{id:1,alias:'GYROS'},{id:2,alias:'Empresa com nome muito comprido — unidade centro'},{id:3,name:'Indisponível',enabled:false}];});
const render=props=>{let tree;act(()=>{tree=renderer.create(<ManagerCompanySelector colors={{}} {...props}/>);});return tree;};
const trigger=tree=>tree.root.findByProps({testID:'manager-company-trigger'});
const option=(tree,id)=>tree.root.findByProps({testID:`manager-company-option-${id}`});
it('opens selection, persists the chosen company and closes the modal',()=>{
 const tree=render();
 act(()=>trigger(tree).props.onPress());
 expect(tree.root.findByType('Modal').props.visible).toBe(true);
 expect(option(tree,1).props.accessibilityState.selected).toBe(true);
 act(()=>option(tree,2).props.onPress());
 expect(mockSelect).toHaveBeenCalledWith(mockCompanies[1]);
 expect(tree.root.findByType('Modal').props.visible).toBe(false);
 act(()=>tree.unmount());
});
it('disables inaccessible companies without changing the current company',()=>{
 const tree=render();
 expect(option(tree,3).props.disabled).toBe(true);
 act(()=>option(tree,3).props.onPress());
 expect(mockSelect).not.toHaveBeenCalled();
 act(()=>tree.unmount());
});
it('keeps the compact selector accessible and closes on a dismiss request',()=>{
 mockWidth=900;const tree=render({compact:true});
 expect(trigger(tree).props.accessibilityLabel).toBe('Selecionar empresa. Atual: GYROS');
 act(()=>trigger(tree).props.onPress());
 act(()=>tree.root.findByType('Modal').props.onRequestClose());
 expect(tree.root.findByType('Modal').props.visible).toBe(false);
 act(()=>tree.unmount());
});
it('shows a static identity when there is only one company',()=>{
 mockCompanies=mockCompanies.slice(0,1);const tree=render();
 expect(tree.root.findAllByProps({testID:'manager-company-trigger'})).toHaveLength(0);
 expect(tree.root.findByType('Brand').props).toMatchObject({subtitle:false});
 act(()=>tree.unmount());
});

it('shows only the logo in the header, with the switcher as a chevron beside it (#2181)',()=>{
 const tree=render({mode:'header'});
 expect(tree.root.findAllByType('CompanyName')).toHaveLength(0);
 const brand=tree.root.findByType('Brand');
 expect(brand.props).toMatchObject({home:true,homeSize:38,homeWidth:96});
 expect(brand.props.homeFallback.props).toMatchObject({testID:'manager-company-name',children:'GYROS',numberOfLines:1});
 const home=tree.root.findByProps({testID:'manager-company-home'});
 expect(home.props.accessibilityLabel).toBe('Logo de GYROS — ir para o Início');
 act(()=>home.props.onPress());
 expect(mockNavigate).toHaveBeenCalledWith('HomePage');
 expect(tree.root.findByType('Modal').props.visible).toBe(false);
 const switcher=trigger(tree);
 expect(switcher.props.accessibilityLabel).toBe('Trocar empresa (atual: GYROS)');
 expect(switcher.findByProps({testID:'manager-company-chevron'})).toBeTruthy();
 expect(switcher.parent).toBe(home.parent);
 expect(home.parent.props.style).toMatchObject({flexDirection:'row'});
 act(()=>switcher.props.onPress());
 expect(tree.root.findByType('Modal').props.visible).toBe(true);
 act(()=>tree.unmount());
});
it('keeps the desktop logo legible and hides the chevron for a single company',()=>{
 mockWidth=1200;mockCompanies=mockCompanies.slice(0,1);
 const tree=render({mode:'header'});
 expect(tree.root.findByType('Brand').props).toMatchObject({homeSize:44,homeWidth:160});
 expect(tree.root.findByType('Brand').props.homeFallback.props.style[1]).toMatchObject({fontSize:18});
 expect(tree.root.findAllByProps({testID:'manager-company-chevron'})).toHaveLength(0);
 expect(tree.root.findAllByProps({testID:'manager-company-trigger'})).toHaveLength(0);
 act(()=>tree.unmount());
});
