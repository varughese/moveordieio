// Shared lobby rules and standings. Tile ownership stays with each runner,
// so a handoff between teammates leaves their team's total unchanged.
const Teams = (() => {
    const list = [
        { id: 'ffa', name: 'Free for all', description: 'Every runner for themselves. Own the most tiles to win.' },
        { id: 'duos', name: 'Duos', description: 'Sky vs Sun. Teammates combine their tiles and can’t hit each other.' },
        { id: 'solo', name: 'One vs all', description: 'The host plays solo against the combined score of everyone else.' }
    ];
    const sides = ['sky', 'sun'];

    function get(mode) {
        return list.find(item => item.id === mode) || list[0];
    }

    function info(team, mode) {
        if (team === 'sky') return { id: team, name: mode === 'solo' ? 'Solo' : 'Sky', color: 'blue' };
        if (team === 'sun') return { id: team, name: mode === 'solo' ? 'Squad' : 'Sun', color: 'yellow' };
        return null;
    }

    function assign(players, mode, hostId, preserve = false) {
        const roster = Object.values(players).sort((a, b) => a.slot - b.slot);
        if (mode === 'solo') {
            const solo = players[hostId] || roster.find(p => !p.bot) || roster[0];
            for (const p of roster) p.team = p === solo ? 'sky' : 'sun';
        } else if (mode === 'duos') {
            // Alternate occupied seats, including bots in nonconsecutive slots.
            // During a round, fill vacancies without moving existing scores.
            const size = { sky: 0, sun: 0 };
            for (const p of roster) {
                if (preserve && sides.includes(p.team)) size[p.team]++;
                else p.team = null;
            }
            for (const p of roster) {
                if (p.team) continue;
                p.team = size.sky <= size.sun ? 'sky' : 'sun';
                size[p.team]++;
            }
        } else {
            for (const p of roster) p.team = null;
        }
    }

    function standings(roster, mode) {
        if (get(mode).id === 'ffa') return [];
        const results = [];
        for (const id of sides) {
            const members = roster.filter(p => p.team === id).map(p => ({ ...p }));
            if (!members.length) continue;
            const score = members.reduce((sum, p) => sum + p.score, 0);
            results.push({ ...info(id, mode), members, score });
        }
        results.sort((a, b) => b.score - a.score);
        for (const team of results) team.rank = team.score === results[0].score ? 1 : 2;
        return results;
    }

    return { list, get, info, assign, standings };
})();

if (typeof module !== 'undefined') module.exports = Teams;
