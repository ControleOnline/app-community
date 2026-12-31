// Placeholder content for the first test build; replaced by back-end data in the next version.
export const mockServiceCategories = [
  {id: 'fitness', icon: 'dumbbell', label: 'Academias'},
  {id: 'nutrition', icon: 'food-apple-outline', label: 'Nutrição'},
  {id: 'clinics', icon: 'stethoscope', label: 'Consultas'},
  {id: 'exams', icon: 'test-tube', label: 'Exames'},
  {id: 'wellness', icon: 'spa-outline', label: 'Bem-estar'},
  {id: 'pharmacy', icon: 'pill', label: 'Farmácias'},
];

export const mockServices = [
  {id: 1, category: 'fitness', icon: 'dumbbell', name: 'Academia Vida Ativa', meta: 'Musculação e funcional · 1,2 km', discount: 30},
  {id: 2, category: 'nutrition', icon: 'food-apple-outline', name: 'Dra. Paula Mendes', meta: 'Nutricionista esportiva · online', discount: 20},
  {id: 3, category: 'clinics', icon: 'stethoscope', name: 'Clínica Bem Viver', meta: 'Clínico geral e cardiologia · 3,4 km', discount: 15},
  {id: 4, category: 'exams', icon: 'test-tube', name: 'Laboratório Central', meta: 'Check-up completo · 2,1 km', discount: 25},
  {id: 5, category: 'wellness', icon: 'spa-outline', name: 'Studio Equilíbrio', meta: 'Pilates e yoga · 800 m', discount: 20},
  {id: 6, category: 'pharmacy', icon: 'pill', name: 'Farmácia Saúde+', meta: 'Medicamentos e suplementos · 500 m', discount: 10},
];

export const mockPersonalInfo = {
  personal: [
    {icon: 'calendar', label: 'Data de nascimento', value: '14/03/1988 · 38 anos'},
    {icon: 'human-male-height', label: 'Altura', value: '1,78 m'},
    {icon: 'gender-male-female', label: 'Sexo', value: 'Masculino'},
    {icon: 'run', label: 'Nível de atividade', value: 'Moderado'},
  ],
  medical: [
    {icon: 'water', label: 'Tipo sanguíneo', value: 'O+'},
    {icon: 'alert-circle-outline', label: 'Alergias', value: 'Dipirona'},
    {icon: 'pill', label: 'Medicamentos em uso', value: 'Nenhum'},
    {icon: 'clipboard-pulse-outline', label: 'Condições', value: 'Hipertensão controlada'},
    {icon: 'needle', label: 'Última vacina', value: 'Gripe · abr/2026'},
  ],
  emergency: [
    {icon: 'account-heart-outline', label: 'Mariana Souza (esposa)', value: '(11) 98888-1234'},
  ],
};
