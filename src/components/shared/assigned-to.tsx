interface Props { teams: { team: { teamName: string } }[]; assignments: { employee: { fullName: string } }[] }

export function AssignedTo({ teams, assignments }: Props) {
  if (teams.length === 0 && assignments.length === 0) return <span className="text-warn">Nobody yet</span>;
  const names = assignments.map((a) => a.employee.fullName).join(", ");
  return teams.length === 0 ? <>{names}</> : <><span className="font-medium">{teams.map((t) => t.team.teamName).join(", ")}</span>{names ? <span className="block text-sm text-soft">{names}</span> : null}</>;
}
