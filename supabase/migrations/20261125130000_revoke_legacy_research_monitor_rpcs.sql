revoke all on function public.create_research_monitor(text, text)
  from public, anon, authenticated;
revoke all on function public.update_research_monitor_thesis(uuid, text)
  from public, anon, authenticated;
revoke all on function public.set_research_monitor_status(uuid, text)
  from public, anon, authenticated;
