namespace TetrisClone.Models;

public class Score
{
    public int Id { get; set; }

    public int Points { get; set; }

    // 🔥 CAMBIO CLAVE
    public Guid UserId { get; set; }

    // 🔥 NOMBRE CORRECTO (no Users)
    public AppUser User { get; set; } = null!;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}