using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TetrisClone.Data;
using TetrisClone.Models;

namespace TetrisClone.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ScoresController(AppDbContext context) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Save([FromBody] int points)
    {
        // 🔥 CAMBIO AQUÍ
        var userIdStr = HttpContext.Session.GetString("UserId");

        if (string.IsNullOrEmpty(userIdStr))
            return Unauthorized();

        // 🔥 convertir a Guid
        if (!Guid.TryParse(userIdStr, out var userId))
            return Unauthorized();

        var score = new Score
        {
            Points = points,
            UserId = userId
        };

        context.Scores.Add(score);
        await context.SaveChangesAsync();

        return Ok();
    }

    [HttpGet("top")]
    public async Task<IActionResult> GetTop()
    {
        var scores = await context.Scores
            .Include(s => s.User)
            .OrderByDescending(s => s.Points)
            .Take(10)
            .Select(s => new {
                s.Points,
                Username = s.User.Username
            })
            .ToListAsync();

        return Ok(scores);
    }
}