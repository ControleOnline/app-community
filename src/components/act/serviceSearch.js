const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Accent- and case-insensitive match on name and description, optionally narrowed to one category.
export const filterServices = (services, query, category) => {
  const term = normalize(query).trim();
  return services.filter(
    service =>
      (!category || service.category === category) &&
      (!term || normalize(`${service.name} ${service.meta}`).includes(term)),
  );
};
