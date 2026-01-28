export const registerSocketHandlers = (io) => {
  io.on('connection', (socket) => {
    socket.on('joinTenant', (tenantId) => {
      if (tenantId) {
        socket.join(`tenant:${tenantId}`);
      }
    });

    socket.on('disconnect', () => {
      // no-op for now
    });
  });
};


