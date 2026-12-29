/** Present the form code separately without changing any stored form identity. */
export function serviceFormChoice(form: { id: string; name: string }) {
  const name = form.name.trim();
  const match = /^(CF\d+)\s*(?:[-–—:]\s*)?(.*)$/i.exec(name);
  // Known built-in form IDs also display their code if administrators renamed them.
  const builtIn = form.id === '00000000-0000-0000-0000-000000000103' ? 'CF103'
    : form.id === '00000000-0000-0000-0000-000000000105' ? 'CF105' : '';
  const code = match?.[1].toUpperCase() || builtIn;
  const defaultTitle = code === 'CF103' ? 'Equipment Service Report' : code === 'CF105' ? 'Quality Control' : 'Service report';
  const title = match ? match[2].trim() || defaultTitle : name || defaultTitle;
  return { code, title, icon: code === 'CF103' ? 'service' : code === 'CF105' ? 'quality' : 'form' } as const;
}
