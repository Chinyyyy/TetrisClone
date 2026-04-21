using Microsoft.AspNetCore.SignalR;

namespace TetrisClone.Hubs
{
    public class GameHub : Hub
    {
        private static Dictionary<string, Lobby> _lobbies = new();
        private static object _lock = new object();

        public async Task JoinLobby(string lobbyId)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, lobbyId);

            lock (_lock)
            {
                if (!_lobbies.ContainsKey(lobbyId))
                {
                    _lobbies[lobbyId] = new Lobby { Id = lobbyId };
                }
            }

            var lobby = _lobbies[lobbyId];
            var player = new Player
            {
                Id = Context.ConnectionId,
                ConnectionId = Context.ConnectionId,
                Name = $"Player {lobby.Players.Count + 1}"
            };

            lobby.Players.Add(player);

            await Clients.Caller.SendAsync("GameStart", player.Id, lobby.Players.ToArray());
            await Clients.OthersInGroup(lobbyId).SendAsync("PlayerJoined", player);
        }

        public async Task AttackPlayer(string lobbyId, string targetId, int lines)
        {
            await Clients.Client(targetId).SendAsync("ReceiveAttack", Context.ConnectionId, lines);
        }

        public async Task UpdateBoard(string lobbyId, string playerId, string[][] board, int[] garbage)
        {
            await Clients.OthersInGroup(lobbyId).SendAsync("PlayerBoardUpdate", playerId, board, garbage);
        }

        public async Task PlayerKilled(string lobbyId, string playerId, int place)
        {
            lock (_lock)
            {
                if (_lobbies.TryGetValue(lobbyId, out var lobby))
                {
                    var player = lobby.Players.FirstOrDefault(p => p.Id == playerId);
                    if (player != null) player.GameOver = true;
                }
            }

            await Clients.Group(lobbyId).SendAsync("PlayerKO", playerId, place);
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            // Limpiar jugador de lobbies
            lock (_lock)
            {
                foreach (var lobby in _lobbies.Values)
                {
                    var player = lobby.Players.FirstOrDefault(p => p.ConnectionId == Context.ConnectionId);
                    if (player != null)
                    {
                        lobby.Players.Remove(player);
                        break;
                    }
                }
            }
            await base.OnDisconnectedAsync(exception);
        }
    }

    public class Lobby
    {
        public string Id { get; set; } = string.Empty;
        public List<Player> Players { get; set; } = new();
        public int AlivePlayers => Players.Count(p => !p.GameOver);
    }

    public class Player
    {
        public string Id { get; set; } = string.Empty;
        public string ConnectionId { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public bool GameOver { get; set; }
        public int Badges { get; set; }
        public int Kos { get; set; }
    }
}