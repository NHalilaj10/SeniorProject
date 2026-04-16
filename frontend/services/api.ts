import axios from 'axios';

// Your laptop's local IP — both devices must be on the same WiFi
const API_BASE = 'http://192.168.0.221:8000';

const api = axios.create({ baseURL: API_BASE, timeout: 10000 });

export const getStandings = (season = '2024-25') =>
  api.get(`/standings/${season}`).then(r => r.data);

export const getMatches = (season = '2024-25') =>
  api.get(`/matches/${season}`).then(r => r.data);

export const getTeams = () =>
  api.get('/teams').then(r => r.data);

export const getTeamMatches = (team: string, season = '2024-25') =>
  api.get(`/matches/team/${encodeURIComponent(team)}`, { params: { season } }).then(r => r.data);

export const getTeamStats = (team: string, season = '2024-25') =>
  api.get(`/teams/${encodeURIComponent(team)}/stats/${season}`).then(r => r.data);

export const getTeamRoster = (team: string, season = '2024-25') =>
  api.get(`/teams/${encodeURIComponent(team)}/roster/${season}`).then(r => r.data);

export const getTeamGoalkeepers = (team: string, season = '2024-25') =>
  api.get(`/teams/${encodeURIComponent(team)}/goalkeeper/${season}`).then(r => r.data);

export const getPlayerStats = (player: string, team: string, season = '2024-25') =>
  api.get(`/players/${encodeURIComponent(player)}/stats`, { params: { season, team } }).then(r => r.data);

export const getTopScorers = (season = '2024-25', limit = 10) =>
  api.get(`/players/top/goals/${season}`, { params: { limit } }).then(r => r.data);

export const getTopAssisters = (season = '2024-25', limit = 10) =>
  api.get(`/players/top/assists/${season}`, { params: { limit } }).then(r => r.data);

export const getGoalkeepers = (season = '2024-25') =>
  api.get(`/goalkeepers/${season}`).then(r => r.data);

export const searchPlayers = (name: string, team: string, season = '2024-25') =>
  api.get('/players/search', { params: { name, team, season } }).then(r => r.data);
