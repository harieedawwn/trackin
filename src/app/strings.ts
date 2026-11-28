// All UI text (Vietnamese). Code and comments stay English.
export const S = {
  start: 'Bật camera',
  loading: 'Đang tải mô hình…',
  modelFail: 'Không tải được mô hình.',
  retry: 'Thử lại',
  noPermission: 'Chưa có quyền dùng camera.',
  noCamera: 'Không tìm thấy camera.',
  camBusy: 'Camera đang được ứng dụng khác dùng.',
  noWebgl: 'Trình duyệt này chưa hỗ trợ hiệu ứng.',
  switchCam: 'Đổi camera',
  debug: {
    toggle: 'Gỡ lỗi', mode: 'Chế độ suy luận', modes: { auto: 'Tự động', main: 'Luồng chính', worker: 'Worker' },
    presets: { smooth: 'Mượt', balanced: 'Cân bằng', snappy: 'Nhạy' },
    minCutoff: 'Cắt thấp', beta: 'Beta', dCutoff: 'Cắt đạo hàm', tipBoost: 'Đầu ngón',
    record: 'Ghi 5 giây', recording: 'Đang ghi…', download: 'Tải về', copy: 'Sao chép', copied: 'Đã chép',
    hand: 'Tay', noHand: 'Chưa thấy tay', open: 'Mở', coasting: 'giữ tạm',
  },
  stats: {
    camera: 'Camera', tracking: 'Tracking', render: 'Hiển thị', inference: 'Suy luận',
    delegate: 'Delegate', resolution: 'Độ phân giải', mode: 'Chế độ', lag: 'Trễ', frames: 'Khung giữ',
  },
} as const;
